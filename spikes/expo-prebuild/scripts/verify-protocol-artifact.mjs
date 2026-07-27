import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lock = JSON.parse(readFileSync(resolve(root, 'protocol-artifact.lock.json'), 'utf8'));
const tarball = resolve(root, lock.tarball);
const actualTarballSha256 = createHash('sha256').update(readFileSync(tarball)).digest('hex');
if (actualTarballSha256 !== lock.tarballSha256) throw new Error('Protocol tarball SHA-256 mismatch');

const sidecar = readFileSync(`${tarball}.sha256`, 'utf8').trim().split(/\s+/u)[0];
if (sidecar !== lock.tarballSha256) throw new Error('Protocol tarball sidecar mismatch');

const require = createRequire(import.meta.url);
const packageJson = require('@mkrate/relay-protocol/package.json');
const manifest = require('@mkrate/relay-protocol/conformance/manifest.json');
const vectors = require('@mkrate/relay-protocol/conformance/vectors.json');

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
if (Object.keys(vectors.classes).length !== 10 || manifest.requiredFixtureClassCount !== 10) {
  throw new Error('Protocol artifact does not contain all ten required fixture classes');
}
for (const [subpath, target] of Object.entries(packageJson.exports)) {
  const targets = typeof target === 'string' ? [target] : Object.values(target);
  if (targets.some((value) => typeof value === 'string' && value.includes('/src/'))) {
    throw new Error(`Protocol export ${subpath} exposes TypeScript source`);
  }
}
if (lock.channelStatus !== 'local-prepublication-evidence-only') throw new Error('Spike must not claim registry provenance');

console.log(JSON.stringify({
  status: 'PASS',
  scope: 'package-shape-and-fixtures-only',
  packageVersion: lock.packageVersion,
  protocolEpoch: lock.protocolEpoch,
  protocolVersion: lock.protocolVersion,
  fixtureClassCount: lock.fixtureClassCount,
  fixtureSetDigestSha256: lock.fixtureSetDigestSha256,
  tarballSha256: lock.tarballSha256,
  sourceCommit: lock.sourceCommit,
  channelStatus: lock.channelStatus,
}, null, 2));
