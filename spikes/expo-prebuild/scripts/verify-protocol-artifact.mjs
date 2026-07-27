import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { x as extractTar } from 'tar';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lock = JSON.parse(readFileSync(resolve(root, 'protocol-artifact.lock.json'), 'utf8'));
const tarball = resolve(root, lock.tarball);
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const actualTarballSha256 = sha256(readFileSync(tarball));
if (actualTarballSha256 !== lock.tarballSha256) throw new Error('Protocol tarball SHA-256 mismatch');

const sidecar = readFileSync(`${tarball}.sha256`, 'utf8').trim().split(/\s+/u)[0];
if (sidecar !== lock.tarballSha256) throw new Error('Protocol tarball sidecar mismatch');

function treeManifest(directory) {
  const rows = [];
  const visit = (current) => {
    for (const name of readdirSync(current).sort()) {
      const path = resolve(current, name);
      const stats = lstatSync(path);
      const pathRelative = relative(directory, path).replaceAll('\\', '/');
      if (stats.isDirectory()) visit(path);
      else if (stats.isSymbolicLink()) rows.push({ path: pathRelative, type: 'symlink', target: readlinkSync(path) });
      else if (stats.isFile()) rows.push({ path: pathRelative, type: 'file', sha256: sha256(readFileSync(path)) });
      else throw new Error(`Unexpected installed artifact entry: ${pathRelative}`);
    }
  };
  visit(directory);
  return rows;
}

function exportTargets(value) {
  if (typeof value === 'string') return [value];
  if (!value || typeof value !== 'object') return [];
  return Object.values(value).flatMap(exportTargets);
}

const require = createRequire(import.meta.url);
const installedPackageJsonPath = require.resolve('@mkrate/relay-protocol/package.json');
const installedPackageRoot = dirname(installedPackageJsonPath);
const extractedRoot = mkdtempSync(resolve(tmpdir(), 'mkrate-protocol-verify-'));
try {
  extractTar({ file: tarball, cwd: extractedRoot, sync: true, strict: true });
  const packedPackageRoot = resolve(extractedRoot, 'package');
  const packageJson = JSON.parse(readFileSync(resolve(packedPackageRoot, 'package.json'), 'utf8'));
  const manifestText = readFileSync(resolve(packedPackageRoot, 'dist/conformance/manifest.json'), 'utf8');
  const vectorsText = readFileSync(resolve(packedPackageRoot, 'dist/conformance/vectors.json'), 'utf8');
  const sumsText = readFileSync(resolve(packedPackageRoot, 'dist/conformance/SHA256SUMS'), 'utf8');
  const manifest = JSON.parse(manifestText);
  const vectors = JSON.parse(vectorsText);

  if (sha256(vectorsText) !== manifest.fixtureSetDigestSha256) throw new Error('Packed fixture-set digest mismatch');
  const expectedSums = `${sha256(manifestText)}  manifest.json\n${sha256(vectorsText)}  vectors.json\n`;
  if (sumsText !== expectedSums) throw new Error('Packed conformance SHA256SUMS mismatch');
  if (Object.keys(vectors.classes).length !== 10 || manifest.requiredFixtureClassCount !== 10) {
    throw new Error('Protocol artifact does not contain all ten required fixture classes');
  }

  const expected = {
    packageVersion: packageJson.version,
    protocolEpoch: manifest.protocolEpoch,
    protocolVersion: manifest.protocolVersion,
    fixtureClassCount: manifest.fixtureClassCount,
    fixtureSetDigestSha256: manifest.fixtureSetDigestSha256,
    artifactInputDigestSha256: manifest.artifactInputDigestSha256,
    sourceCommit: manifest.sourceCommit,
    sourceTreeState: manifest.sourceTreeState,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (lock[key] !== value) throw new Error(`Protocol lock mismatch: ${key}`);
  }

  for (const hook of ['preinstall', 'install', 'postinstall']) {
    if (packageJson.scripts?.[hook]) throw new Error(`Protocol artifact contains forbidden consumer hook: ${hook}`);
  }
  for (const [subpath, target] of Object.entries(packageJson.exports)) {
    const targets = exportTargets(target);
    if (targets.length === 0) throw new Error(`Protocol export ${subpath} has no target`);
    for (const value of targets) {
      if ((value.endsWith('.ts') && !value.endsWith('.d.ts')) || /\/(?:src|source)\//u.test(value) || (!value.startsWith('./dist/') && value !== './package.json')) {
        throw new Error(`Protocol export ${subpath} escapes compiled package surface: ${value}`);
      }
    }
  }

  const packedTree = treeManifest(packedPackageRoot);
  const installedTree = treeManifest(installedPackageRoot);
  if (JSON.stringify(installedTree) !== JSON.stringify(packedTree)) {
    throw new Error('Installed protocol package bytes do not match the verified tarball');
  }

  if (lock.channelStatus !== 'local-prepublication-evidence-only') throw new Error('Spike must not claim registry provenance');

  console.log(JSON.stringify({
    status: 'PASS',
    scope: 'verified-tarball-installed-bytes-and-fixtures',
    packageVersion: lock.packageVersion,
    protocolEpoch: lock.protocolEpoch,
    protocolVersion: lock.protocolVersion,
    fixtureClassCount: lock.fixtureClassCount,
    fixtureSetDigestSha256: lock.fixtureSetDigestSha256,
    tarballSha256: lock.tarballSha256,
    installedFileCount: installedTree.length,
    sourceCommit: lock.sourceCommit,
    channelStatus: lock.channelStatus,
  }, null, 2));
} finally {
  rmSync(extractedRoot, { recursive: true, force: true });
}
