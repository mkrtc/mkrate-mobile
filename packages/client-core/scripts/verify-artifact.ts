import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import {
  BRIDGE_PROTOCOL_VERSION,
  canonicalJson,
  hashBridgeToken,
  hashCommandIdempotencyInput,
  hashPairingSecretLookup,
  parseBridgeMessage,
  parsePairingQrPayload,
} from "@mkrate/bridge-protocol";
import { BRIDGE_CONFORMANCE_DERIVED, BRIDGE_CONFORMANCE_INPUTS } from "@mkrate/bridge-protocol/fixtures";

interface ArtifactLock {
  readonly schemaVersion: number;
  readonly package: string;
  readonly version: string;
  readonly artifact: string;
  readonly sha256: string;
  readonly source: { readonly commit: string; readonly protocolEpoch: string };
  readonly status: string;
}

interface Manifest {
  readonly schemaVersion: number;
  readonly packageName: string;
  readonly packageVersion: string;
  readonly protocolEpoch: string;
  readonly protocolVersion: number;
  readonly fixtureClassCount: number;
  readonly requiredFixtureClassCount: number;
  readonly fixtureSetDigestSha256: string;
}

function sha256(value: Uint8Array | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function walk(root: string): string[] {
  const output: string[] = [];
  for (const entry of readdirSync(root)) {
    const absolute = join(root, entry);
    if (statSync(absolute).isDirectory()) output.push(...walk(absolute));
    else output.push(absolute);
  }
  return output;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const packageRoot = resolve(import.meta.dir, "..");
const repoRoot = resolve(packageRoot, "../..");
const lock = JSON.parse(readFileSync(join(repoRoot, "bridge-protocol-artifact.lock.json"), "utf8")) as ArtifactLock;
const artifactPath = join(repoRoot, lock.artifact);
const installedRoot = join(packageRoot, "node_modules/@mkrate/bridge-protocol");
const installedPackage = JSON.parse(readFileSync(join(installedRoot, "package.json"), "utf8")) as { readonly name: string; readonly version: string };

assert(lock.schemaVersion === 1, "Unsupported artifact lock schema");
assert(lock.package === "@mkrate/bridge-protocol" && lock.version === "1.0.1", "Unexpected protocol lock identity");
assert(lock.source.protocolEpoch === "mkrate-bridge/v1", "Unexpected protocol epoch");
assert(lock.status === "local-vertical-slice-only-not-published", "Artifact publication status changed without governance review");
assert(/^[0-9a-f]{40}$/.test(lock.source.commit), "Canonical source commit must be exact");
assert(installedPackage.name === lock.package && installedPackage.version === lock.version, "Installed package identity differs from lock");
assert(sha256(readFileSync(artifactPath)) === lock.sha256, "Vendored tarball bytes differ from approved lock");

const listed = Bun.spawnSync(["tar", "-tzf", artifactPath]);
assert(listed.exitCode === 0, "Unable to list protocol artifact");
const artifactFiles = new Set(new TextDecoder().decode(listed.stdout).trim().split("\n").filter((entry) => entry !== "" && !entry.endsWith("/")).map((entry) => entry.replace(/^package\//, "")));
const installedFiles = walk(installedRoot).map((path) => relative(installedRoot, path).replaceAll("\\", "/"));
assert(installedFiles.length === artifactFiles.size, "Installed package file count differs from approved tarball");
for (const installedFile of installedFiles) {
  assert(artifactFiles.has(installedFile), `Installed package contains non-artifact file: ${installedFile}`);
  const extracted = Bun.spawnSync(["tar", "-xOzf", artifactPath, `package/${installedFile}`]);
  assert(extracted.exitCode === 0, `Unable to extract ${installedFile} from approved tarball`);
  assert(sha256(readFileSync(join(installedRoot, installedFile))) === sha256(extracted.stdout), `Installed bytes differ for ${installedFile}`);
}

const manifestBytes = readFileSync(join(installedRoot, "dist/conformance/manifest.json"));
const vectorsBytes = readFileSync(join(installedRoot, "dist/conformance/vectors.json"));
const sumsText = readFileSync(join(installedRoot, "dist/conformance/SHA256SUMS"), "utf8");
const manifest = JSON.parse(manifestBytes.toString("utf8")) as Manifest;
const vectors = JSON.parse(vectorsBytes.toString("utf8")) as {
  readonly classes: Record<string, Record<string, unknown>>;
};
assert(manifest.packageName === lock.package && manifest.packageVersion === lock.version, "Conformance manifest package mismatch");
assert(manifest.protocolEpoch === lock.source.protocolEpoch && manifest.protocolVersion === BRIDGE_PROTOCOL_VERSION, "Conformance protocol mismatch");
assert(manifest.fixtureClassCount === 10 && manifest.requiredFixtureClassCount === 10, "Required conformance class count changed");
assert(Object.keys(vectors.classes).length === manifest.requiredFixtureClassCount, "Conformance class set is incomplete");
assert(sha256(vectorsBytes) === manifest.fixtureSetDigestSha256, "Canonical vectors digest mismatch");
for (const line of sumsText.trim().split("\n")) {
  const [expected, file] = line.split(/\s+/, 2);
  assert(expected !== undefined && file !== undefined, "Malformed canonical SHA256SUMS");
  assert(sha256(readFileSync(join(installedRoot, "dist/conformance", file))) === expected, `Canonical checksum mismatch: ${file}`);
}

const identityClass = vectors.classes["02-identifiers-tokens-and-hashes"] as { readonly inputs?: unknown; readonly expected?: Record<string, unknown> } | undefined;
assert(identityClass !== undefined, "Identity/hash conformance class missing");
assert(canonicalJson(identityClass.inputs) === canonicalJson(BRIDGE_CONFORMANCE_INPUTS), "Runtime conformance inputs differ from byte-bound vectors");
assert(identityClass.expected?.bindingTokenHash === hashBridgeToken(BRIDGE_CONFORMANCE_INPUTS.bindingToken), "Binding token hash runtime mismatch");
assert(identityClass.expected?.pairingSecretHash === hashPairingSecretLookup(BRIDGE_CONFORMANCE_INPUTS.pairingSecret), "Pairing lookup hash runtime mismatch");
const qrClass = vectors.classes["03-pairing-qr-and-manual-code"] as { readonly qrPayload?: string; readonly parsedQrPayload?: unknown } | undefined;
assert(qrClass !== undefined && typeof qrClass.qrPayload === "string", "QR conformance class missing");
assert(canonicalJson(parsePairingQrPayload(qrClass.qrPayload)) === canonicalJson(qrClass.parsedQrPayload), "QR parser differs from canonical vectors");
assert(BRIDGE_CONFORMANCE_DERIVED.qrPayload === qrClass.qrPayload, "Runtime derived QR bytes differ from vectors");

for (const className of ["04-deployment-enrollment-auth-rotation", "05-pairing-request-approval-and-ack", "06-closed-command-result-union", "07-timeline-snapshot-cursor-replay-resync"] as const) {
  const fixtureClass = vectors.classes[className] as { readonly valid?: readonly unknown[] } | undefined;
  assert(fixtureClass?.valid !== undefined, `Valid messages missing from ${className}`);
  for (const message of fixtureClass.valid) parseBridgeMessage(canonicalJson(message));
}
const commandClass = vectors.classes["06-closed-command-result-union"] as { readonly commandIdempotencyHash?: string; readonly valid?: readonly unknown[] };
const commandRequest = commandClass.valid?.find((value): value is Record<string, unknown> => typeof value === "object" && value !== null && "type" in value && value.type === "command.request");
assert(commandRequest !== undefined, "Canonical command request fixture missing");
assert(commandClass.commandIdempotencyHash === hashCommandIdempotencyInput({
  deploymentId: BRIDGE_CONFORMANCE_INPUTS.deploymentId,
  bindingId: BRIDGE_CONFORMANCE_INPUTS.bindingId,
  idempotencyKey: BRIDGE_CONFORMANCE_INPUTS.idempotencyKey,
  command: commandRequest.payload,
}), "Command idempotency runtime hash differs from canonical vectors");

console.log(JSON.stringify({
  ok: true,
  package: lock.package,
  version: lock.version,
  artifactSha256: lock.sha256,
  fixtureSetSha256: manifest.fixtureSetDigestSha256,
  fixtureClasses: manifest.requiredFixtureClassCount,
  installedFiles: installedFiles.length,
  sourceCommit: lock.source.commit,
}));
