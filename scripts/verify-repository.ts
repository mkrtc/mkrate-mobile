import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

function walk(root: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(root)) {
    if (entry === ".git" || entry === "node_modules") continue;
    const absolute = join(root, entry);
    if (statSync(absolute).isDirectory()) files.push(...walk(absolute));
    else files.push(absolute);
  }
  return files;
}

function fail(message: string): never {
  throw new Error(message);
}

const root = resolve(import.meta.dir, "..");
const files = walk(root);
const markdown = files.filter((path) => path.endsWith(".md"));
const missingLinks: string[] = [];
const linkPattern = /(?<!!)\[[^\]]+\]\(([^)]+)\)/g;
for (const path of markdown) {
  const text = readFileSync(path, "utf8");
  for (const match of text.matchAll(linkPattern)) {
    const target = match[1]?.split("#", 1)[0];
    if (target === undefined || target === "" || target.includes("://") || target.startsWith("mailto:")) continue;
    const decoded = decodeURIComponent(target);
    if (!existsSync(resolve(dirname(path), decoded))) missingLinks.push(`${relative(root, path)} -> ${target}`);
  }
}
if (missingLinks.length > 0) fail(`Broken local Markdown links:\n${missingLinks.join("\n")}`);

const staleClaims = [
  "no executable Bridge client or Bridge server work has started",
  "No production Bridge client, protocol adapter",
  "Production client bootstrap remains blocked at the protocol adapter",
];
for (const claim of staleClaims) {
  for (const path of markdown) {
    if (readFileSync(path, "utf8").includes(claim)) fail(`Stale implementation claim in ${relative(root, path)}: ${claim}`);
  }
}

const productionFiles = files.filter((path) => path.includes(`${join("packages", "client-core")}`) && path.endsWith(".ts"));
for (const path of productionFiles) {
  const text = readFileSync(path, "utf8");
  if (text.includes("spikes/bridge-v1-headless") || text.includes("spikes/expo-prebuild")) {
    fail(`Production client core imports or references a disposable spike: ${relative(root, path)}`);
  }
}

const index = readFileSync(join(root, "packages/client-core/src/index.ts"), "utf8");
if (index.includes("tests/") || index.includes("support/fakes")) fail("Production exports include test-only adapters");

const artifactLock = JSON.parse(readFileSync(join(root, "bridge-protocol-artifact.lock.json"), "utf8")) as {
  readonly version?: string;
  readonly artifact?: string;
  readonly sha256?: string;
  readonly source?: { readonly commit?: string };
};
if (artifactLock.version !== "1.0.1" || artifactLock.artifact !== "vendor/mkrate-bridge-protocol-1.0.1.tgz") {
  fail("Repository protocol lock is not pinned to the canonical 1.0.1 filename");
}
if (artifactLock.sha256 !== "9ec050cfe35d8fdc960e2e6a345e2268bb59be655a0ff031c1f999dc7b14d637") {
  fail("Repository protocol lock does not contain the approved Wave A tarball digest");
}
if (artifactLock.source?.commit !== "6cbc6e8faef8f0766472a2b7fa7b7b359140f06f") {
  fail("Repository protocol lock does not contain the approved Wave A source commit");
}
const clientPackage = readFileSync(join(root, "packages/client-core/package.json"), "utf8");
if (!clientPackage.includes("vendor/mkrate-bridge-protocol-1.0.1.tgz")) fail("Production core dependency is not pinned to protocol 1.0.1");
if (!existsSync(join(root, "spikes/bridge-v1-headless/ARCHIVED.md"))) fail("Disposable headless spike is not explicitly archived");

console.log(JSON.stringify({ ok: true, markdownFiles: markdown.length, productionTypeScriptFiles: productionFiles.length, protocolVersion: artifactLock.version }));
