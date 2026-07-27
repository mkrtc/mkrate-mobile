import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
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
  details = {
    apkSha256: createHash('sha256').update(readFileSync(apk)).digest('hex'),
    minSdk: 30,
    targetSdk: 36,
    debuggable: false,
    signing: debugSigned ? 'non-production-debug' : 'non-debug-unclassified',
    forbiddenPermissionsPresent: false,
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
  scope: `${platform}-release-wiring-only`,
  details,
  limitations: platform === 'android'
    ? ['Does not prove production signing', 'Does not prove crypto/vault/camera/push/lifecycle behavior', 'Current device evidence does not cover minimum API 30']
    : ['Generic build is not physical-device evidence', 'Does not prove signing, Keychain, APNs, camera, or lifecycle behavior'],
}, null, 2));
