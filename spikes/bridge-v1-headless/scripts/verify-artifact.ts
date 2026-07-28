import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
interface ArtifactLock {
  readonly package: string;
  readonly version: string;
  readonly artifact: string;
  readonly sha256: string;
}

const packageRoot = resolve(import.meta.dir, "..");
const repoRoot = resolve(packageRoot, "../..");
const lockPath = join(repoRoot, "bridge-protocol-artifact.lock.json");
const lock = JSON.parse(readFileSync(lockPath, "utf8")) as ArtifactLock;
const installedPackage = JSON.parse(
  readFileSync(join(packageRoot, "node_modules/@mkrate/bridge-protocol/package.json"), "utf8"),
) as { readonly name: string; readonly version: string };

if (lock.package !== "@mkrate/bridge-protocol") {
  throw new Error(`Unexpected protocol package in root lock: ${lock.package}`);
}
if (lock.version !== "1.0.0") {
  throw new Error(`Unexpected protocol version in root lock: ${lock.version}`);
}
if (installedPackage.name !== lock.package || installedPackage.version !== lock.version) {
  throw new Error(`Installed protocol package ${installedPackage.name}@${installedPackage.version} does not match root lock`);
}

const artifactPath = join(repoRoot, lock.artifact);
const actual = createHash("sha256").update(readFileSync(artifactPath)).digest("hex");
if (actual !== lock.sha256) {
  throw new Error(`Bridge protocol artifact hash mismatch: expected ${lock.sha256}, got ${actual}`);
}

console.log(JSON.stringify({ ok: true, package: lock.package, version: lock.version, artifact: lock.artifact, sha256: actual }));
