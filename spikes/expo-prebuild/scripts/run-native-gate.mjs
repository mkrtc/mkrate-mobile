import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const platform = process.argv[2];
if (platform !== 'android' && platform !== 'ios') throw new Error('Expected android or ios');
if (platform === 'ios' && process.platform !== 'darwin') {
  console.error('BLOCKED: iOS release evidence requires macOS, Xcode, signing/simulator configuration, and device runs.');
  process.exit(2);
}
if (platform === 'android') {
  const sdk = process.env.ANDROID_SDK_ROOT ?? process.env.ANDROID_HOME;
  if (!sdk || !existsSync(resolve(sdk, 'platforms/android-36')) || !existsSync(resolve(sdk, 'build-tools/36.0.0'))) {
    console.error('BLOCKED: Android SDK platform 36 and build-tools 36.0.0 are required.');
    process.exit(2);
  }
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const expo = resolve(root, 'node_modules/.bin/expo');
const args = ['run:' + platform, '--no-bundler'];
if (platform === 'android') args.push('--variant', 'release');
else args.push('--configuration', 'Release', '--device', 'generic', '--output', resolve(root, 'build/ios-release-evidence'));
const result = spawnSync(expo, args, { stdio: 'inherit', env: { ...process.env, EXPO_NO_TELEMETRY: '1' } });
if (result.status === 0) {
  console.log(JSON.stringify({
    status: 'PASS',
    scope: `${platform}-release-wiring-only`,
    limitations: platform === 'android'
      ? ['Does not prove production signing', 'Does not prove crypto/vault/camera/push/lifecycle behavior', 'Current device evidence does not cover minimum API 30']
      : ['Generic build is not physical-device evidence', 'Does not prove signing, Keychain, APNs, camera, or lifecycle behavior'],
  }, null, 2));
}
process.exit(result.status ?? 1);
