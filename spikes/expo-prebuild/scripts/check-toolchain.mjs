import { existsSync, readFileSync } from 'node:fs';
import { delimiter, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const userAgent = process.env.npm_config_user_agent ?? '';
const bunMatch = userAgent.match(/bun\/(\d+\.\d+\.\d+)/u);
const bunVersion = bunMatch?.[1] ?? spawnSync('bun', ['--version'], { encoding: 'utf8' }).stdout.trim();
if (bunVersion !== '1.3.14') throw new Error(`Bun 1.3.14 required, found ${bunVersion || 'unknown'}`);

const [nodeMajor = 0, nodeMinor = 0] = process.versions.node.split('.').map(Number);
if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 13)) {
  throw new Error(`Node >=22.13 required, found ${process.versions.node}`);
}

const rustcVersion = spawnSync('rustc', ['--version'], { encoding: 'utf8' }).stdout.trim();
const cargoVersion = spawnSync('cargo', ['--version'], { encoding: 'utf8' }).stdout.trim();
if (!rustcVersion.startsWith('rustc 1.96.1 ')) throw new Error(`Rust 1.96.1 required, found ${rustcVersion || 'unknown'}`);
if (!cargoVersion.startsWith('cargo 1.96.1 ')) throw new Error(`Cargo 1.96.1 required, found ${cargoVersion || 'unknown'}`);

const javaHome = process.env.JAVA_HOME;
const javac = javaHome ? resolve(javaHome, 'bin/javac') : 'javac';
const javacResult = spawnSync(javac, ['-version'], { encoding: 'utf8', env: { ...process.env, PATH: javaHome ? `${resolve(javaHome, 'bin')}${delimiter}${process.env.PATH}` : process.env.PATH } });
const androidSdk = process.env.ANDROID_SDK_ROOT ?? process.env.ANDROID_HOME;
const androidPlatformReady = Boolean(androidSdk && existsSync(resolve(androidSdk, 'platforms/android-36')));
const androidBuildToolsReady = Boolean(androidSdk && existsSync(resolve(androidSdk, 'build-tools/36.0.0')));

console.log(JSON.stringify({
  status: 'PASS',
  packageManager: `bun@${bunVersion}`,
  node: process.versions.node,
  expo: packageJson.dependencies.expo,
  reactNative: packageJson.dependencies['react-native'],
  rust: rustcVersion,
  cargo: cargoVersion,
  java17: javacResult.status === 0 && /17\./u.test(`${javacResult.stdout}${javacResult.stderr}`),
  androidSdk36: androidPlatformReady,
  androidBuildTools36: androidBuildToolsReady,
  androidNativeBuild: androidPlatformReady && androidBuildToolsReady && javacResult.status === 0 ? 'AVAILABLE' : 'BLOCKED',
  iosNativeBuild: process.platform === 'darwin' ? 'AVAILABLE' : 'BLOCKED',
  note: 'Blocked native toolchains do not invalidate host package/prebuild evidence and cannot produce native PASS.',
}, null, 2));
