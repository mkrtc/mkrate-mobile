import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const spikeRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const lock = JSON.parse(
  await readFile(resolve(spikeRoot, "brand-assets.lock.json"), "utf8"),
);

for (const [relativePath, expected] of Object.entries(lock.files)) {
  const bytes = await readFile(resolve(spikeRoot, relativePath));
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== expected) {
    throw new Error(
      `Brand asset hash mismatch for ${relativePath}: expected ${expected}, got ${actual}`,
    );
  }
}

if (lock.files[lock.canonicalSource] !== lock.canonicalSha256) {
  throw new Error(
    "Brand lock canonical source hash does not match canonicalSha256",
  );
}

const appConfig = JSON.parse(
  await readFile(resolve(spikeRoot, "app.json"), "utf8"),
);
if (
  appConfig.expo?.android?.adaptiveIcon?.backgroundColor !==
  lock.adaptiveBackgroundColor
) {
  throw new Error(
    "Android adaptive icon background does not match the approved abyss color",
  );
}

console.log(
  `Verified ${Object.keys(lock.files).length} Mkrate kraken brand assets`,
);
