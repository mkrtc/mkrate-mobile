import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const spikeRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const run = (command, args, options = {}) => {
  const encoding = Object.hasOwn(options, 'encoding') ? options.encoding : 'utf8';
  const result = spawnSync(command, args, { cwd: options.cwd ?? spikeRoot, encoding, maxBuffer: 128 * 1024 * 1024, env: options.env ?? process.env, input: options.input });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed\n${result.stdout ?? ''}\n${result.stderr ?? ''}`);
  return result;
};
const repositoryRoot = run('git', ['rev-parse', '--show-toplevel']).stdout.trim();
const spikeRelative = relative(repositoryRoot, spikeRoot);
const dirty = run('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: repositoryRoot }).stdout.trim();
if (dirty && process.env.MKRATE_ALLOW_DIRTY_SPIKE !== '1') throw new Error('Clean committed source is required for reproducible prebuild evidence');
if (dirty) throw new Error('Dirty override cannot produce git-archive evidence; commit the reviewed spike inputs first');

function archiveHead(destination) {
  mkdirSync(destination, { recursive: true });
  const archive = run('git', ['archive', '--format=tar', 'HEAD'], { cwd: repositoryRoot, encoding: null }).stdout;
  run('tar', ['-xf', '-', '-C', destination], { cwd: repositoryRoot, input: archive });
}

function snapshotTree(root) {
  const rows = [];
  const visit = (directory) => {
    for (const name of readdirSync(directory).sort()) {
      const path = resolve(directory, name);
      const stats = lstatSync(path);
      const pathRelative = relative(root, path).replaceAll('\\', '/');
      if (stats.isDirectory()) {
        rows.push({ path: pathRelative + '/', type: 'directory', mode: (stats.mode & 0o777).toString(8) });
        visit(path);
      } else if (stats.isSymbolicLink()) {
        rows.push({ path: pathRelative, type: 'symlink', mode: (stats.mode & 0o777).toString(8), target: readlinkSync(path) });
      } else if (stats.isFile()) {
        rows.push({ path: pathRelative, type: 'file', mode: (stats.mode & 0o777).toString(8), sha256: createHash('sha256').update(readFileSync(path)).digest('hex') });
      }
    }
  };
  visit(root);
  return rows;
}

const tempRoot = mkdtempSync(resolve(tmpdir(), 'mkrate-mobile-prebuild-'));
const preserve = process.env.MKRATE_KEEP_PREBUILD === '1';
let failed = false;
try {
  const runs = [];
  for (const label of ['a', 'b']) {
    const checkout = resolve(tempRoot, label);
    archiveHead(checkout);
    const app = resolve(checkout, spikeRelative);
    run('bun', ['install', '--frozen-lockfile'], { cwd: app });
    run(resolve(app, 'node_modules/.bin/expo'), ['prebuild', '--clean', '--no-install', '--platform', 'all'], {
      cwd: app,
      env: {
        ...process.env,
        CI: '1',
        EXPO_OFFLINE: '1',
        EXPO_NO_TELEMETRY: '1',
        EXPO_NO_GIT_STATUS: '1',
      },
    });
    const snapshot = {
      android: snapshotTree(resolve(app, 'android')),
      ios: snapshotTree(resolve(app, 'ios')),
    };
    const snapshotPath = resolve(tempRoot, `${label}.json`);
    writeFileSync(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
    runs.push({ app, snapshot, snapshotPath });
  }

  if (JSON.stringify(runs[0].snapshot) !== JSON.stringify(runs[1].snapshot)) {
    const diff = spawnSync('diff', ['-ruN', resolve(runs[0].app, 'android'), resolve(runs[1].app, 'android')], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
    const iosDiff = spawnSync('diff', ['-ruN', resolve(runs[0].app, 'ios'), resolve(runs[1].app, 'ios')], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
    console.error(`${diff.stdout}\n${iosDiff.stdout}`);
    throw new Error(`Clean prebuild is non-deterministic; evidence preserved at ${tempRoot}`);
  }

  const digest = createHash('sha256').update(JSON.stringify(runs[0].snapshot)).digest('hex');
  console.log(JSON.stringify({ status: 'PASS', scope: 'same-host-clean-prebuild-source-only', generatedTreeDigestSha256: digest, files: runs[0].snapshot.android.length + runs[0].snapshot.ios.length, limitations: ['No native compilation', 'No signed-binary reproducibility claim', 'Linux iOS generation is static evidence only'] }, null, 2));
} catch (error) {
  failed = true;
  throw error;
} finally {
  if (!preserve && !failed) rmSync(tempRoot, { recursive: true, force: true });
  else console.error(`Prebuild evidence retained at ${tempRoot}`);
}
