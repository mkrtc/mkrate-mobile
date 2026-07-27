import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const platform = process.argv[2];
if (platform !== 'android' && platform !== 'ios') throw new Error('Expected android or ios');
if (platform === 'ios' && process.platform !== 'darwin') {
  console.error('BLOCKED: iOS release evidence requires macOS, Xcode, signing/simulator configuration, and device runs.');
  process.exit(2);
}
const sdk = process.env.ANDROID_SDK_ROOT ?? process.env.ANDROID_HOME;
if (platform === 'android' && (!sdk || !existsSync(resolve(sdk, 'platforms/android-36')) || !existsSync(resolve(sdk, 'build-tools/36.0.0')))) {
  console.error('BLOCKED: Android SDK platform 36 and build-tools 36.0.0 are required.');
  process.exit(2);
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', env: process.env });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed\n${result.stdout}\n${result.stderr}`);
  return `${result.stdout}${result.stderr}`;
}

let ndkRoot;
let llvmReadelf;
if (platform === 'android') {
  const requiredNdkVersion = '27.1.12297006';
  ndkRoot = process.env.ANDROID_NDK_ROOT ?? resolve(sdk, `ndk/${requiredNdkVersion}`);
  const sourceProperties = resolve(ndkRoot, 'source.properties');
  if (!existsSync(sourceProperties) || !readFileSync(sourceProperties, 'utf8').includes(`Pkg.Revision = ${requiredNdkVersion}`)) {
    console.error(`BLOCKED: exact Android NDK ${requiredNdkVersion} is required.`);
    process.exit(2);
  }
  const hostCandidates = process.platform === 'linux' && process.arch === 'x64'
    ? ['linux-x86_64']
    : process.platform === 'darwin' && process.arch === 'arm64'
      ? ['darwin-arm64', 'darwin-x86_64']
      : process.platform === 'darwin' && process.arch === 'x64'
        ? ['darwin-x86_64']
        : [];
  const hostTag = hostCandidates.find((candidate) =>
    existsSync(resolve(ndkRoot, `toolchains/llvm/prebuilt/${candidate}`)));
  if (!hostTag) {
    console.error(`BLOCKED: pinned NDK has no supported toolchain for ${process.platform}/${process.arch}.`);
    process.exit(2);
  }
  llvmReadelf = resolve(ndkRoot, `toolchains/llvm/prebuilt/${hostTag}/bin/llvm-readelf`);
  if (!existsSync(llvmReadelf)) throw new Error(`Pinned NDK llvm-readelf is missing: ${llvmReadelf}`);

  const rustCargo = process.env.MKRATE_RUST_CARGO;
  if (!rustCargo || !isAbsolute(rustCargo) || !existsSync(rustCargo)) {
    console.error('BLOCKED: MKRATE_RUST_CARGO must be an absolute path to exact Cargo 1.96.1.');
    process.exit(2);
  }
  const cargoVersion = run(rustCargo, ['--version']).trim();
  if (!cargoVersion.startsWith('cargo 1.96.1 ')) throw new Error(`Cargo 1.96.1 required, found ${cargoVersion}`);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const expo = resolve(root, 'node_modules/.bin/expo');
const output = resolve(root, 'build/ios-release-evidence');
const androidBuildOnly = platform === 'android' && process.env.MKRATE_ANDROID_BUILD_ONLY === '1';
let result;
if (androidBuildOnly) {
  result = spawnSync(resolve(root, 'android/gradlew'), ['app:assembleRelease'], {
    cwd: resolve(root, 'android'),
    stdio: 'inherit',
    env: process.env,
  });
} else {
  const args = ['run:' + platform, '--no-bundler'];
  if (platform === 'android') args.push('--variant', 'release');
  else args.push('--configuration', 'Release', '--device', 'generic', '--output', output);
  result = spawnSync(expo, args, { stdio: 'inherit', env: { ...process.env, EXPO_NO_TELEMETRY: '1' } });
}
if (result.status !== 0) process.exit(result.status ?? 1);

let details;
if (platform === 'android') {
  const apk = resolve(root, 'android/app/build/outputs/apk/release/app-release.apk');
  if (!existsSync(apk)) throw new Error('Release APK was not produced');
  const aapt = resolve(sdk, 'build-tools/36.0.0/aapt');
  const apksigner = resolve(sdk, 'build-tools/36.0.0/apksigner');
  const badging = run(aapt, ['dump', 'badging', apk]);
  const permissions = run(aapt, ['dump', 'permissions', apk]);
  const signature = run(apksigner, ['verify', '--verbose', '--print-certs', apk]);
  for (const expected of ["package: name='com.mkrate.spike.prebuild'", "sdkVersion:'30'", "targetSdkVersion:'36'"]) {
    if (!badging.includes(expected)) throw new Error(`Release APK metadata mismatch: ${expected}`);
  }
  if (badging.includes('application-debuggable')) throw new Error('Release APK is debuggable');
  for (const forbidden of ['SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'READ_MEDIA_IMAGES', 'RECORD_AUDIO']) {
    if (permissions.includes(forbidden)) throw new Error(`Release APK contains forbidden permission: ${forbidden}`);
  }
  if (!signature.includes('Verifies')) throw new Error('Release APK signature verification failed');
  const debugSigned = signature.includes('CN=Android Debug');
  const apkEntries = run('unzip', ['-Z1', apk]);
  if (/^lib\/(?:armeabi-v7a|x86)\//mu.test(apkEntries)) {
    throw new Error('Release APK contains a 32-bit ABI without the Rust security library');
  }
  const rustJniLibraries = {};
  const extractionRoot = resolve(root, 'build/rust-jni-apk-verification');
  rmSync(extractionRoot, { recursive: true, force: true });
  mkdirSync(extractionRoot, { recursive: true });
  for (const abi of ['arm64-v8a', 'x86_64']) {
    const entry = `lib/${abi}/libmkrate_native_security.so`;
    const extracted = spawnSync('unzip', ['-p', apk, entry]);
    if (extracted.status !== 0 || extracted.stdout.length === 0) throw new Error(`Release APK is missing ${entry}`);
    const output = resolve(extractionRoot, `${abi}.so`);
    writeFileSync(output, extracted.stdout);
    const symbols = run(llvmReadelf, ['-Ws', output]);
    const segments = run(llvmReadelf, ['-lW', output]);
    const dynamic = run(llvmReadelf, ['-dW', output]);
    if (!symbols.includes('Java_expo_modules_mkratenativesecurity_MkrateNativeSecurityBridge_runPrimitiveProbe')) {
      throw new Error(`Rust JNI probe symbol is missing for ${abi}`);
    }
    if (!segments.includes('GNU_RELRO') || !segments.includes('GNU_STACK') || /GNU_STACK[^\n]*RWE/u.test(segments)) {
      throw new Error(`Rust JNI ELF hardening is incomplete for ${abi}`);
    }
    if (!dynamic.includes('BIND_NOW')) throw new Error(`Rust JNI eager binding is missing for ${abi}`);
    const needed = [...dynamic.matchAll(/Shared library: \[([^\]]+)\]/gu)].map((match) => match[1]).sort();
    if (needed.join(',') !== 'libc.so,libdl.so') throw new Error(`Unexpected Rust JNI dependency for ${abi}: ${needed.join(',')}`);
    rustJniLibraries[abi] = {
      sha256: createHash('sha256').update(extracted.stdout).digest('hex'),
      jniProbeExported: true,
      nonExecutableStack: true,
      relro: true,
      bindNow: true,
      needed,
    };
  }
  details = {
    apkSha256: createHash('sha256').update(readFileSync(apk)).digest('hex'),
    minSdk: 30,
    targetSdk: 36,
    debuggable: false,
    signing: debugSigned ? 'non-production-debug' : 'non-debug-unclassified',
    forbiddenPermissionsPresent: false,
    supportedAbis: ['arm64-v8a', 'x86_64'],
    rustJniLibraries,
    physicalDeviceInstallRequested: !androidBuildOnly,
  };
} else {
  if (!existsSync(output) || !readdirSync(output, { recursive: true }).some((entry) => entry.endsWith('.app'))) {
    throw new Error('Xcode Release configuration did not produce an app bundle');
  }
  details = { configuration: 'Release', target: 'generic', physicalDevice: false };
}

console.log(JSON.stringify({
  status: 'PASS',
  scope: platform === 'android' ? 'android-release-build-package-static-artifact' : 'ios-release-wiring-only',
  details,
  limitations: platform === 'android'
    ? ['Does not prove production signing', 'Build-only mode does not prove Rust JNI runtime execution', 'Does not prove Noise handles, vault, camera, push, or lifecycle behavior', 'Current device evidence does not cover minimum API 30']
    : ['Generic build is not physical-device evidence', 'Does not prove signing, Keychain, APNs, camera, or lifecycle behavior'],
}, null, 2));
