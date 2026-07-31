import {
  chmodSync,
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";

export interface PathRef {
  readonly area: "secrets" | "state" | "control";
  readonly path: string;
}

export interface ControlRoots {
  readonly secrets: string;
  readonly state: string;
  readonly control: string;
}

const DIRECTORY_MODE = 0o700;
const FILE_MODE = 0o600;

function permissions(mode: number): number {
  return mode & 0o777;
}

export function assertPrivateDirectory(path: string): string {
  const ownStat = lstatSync(path);
  if (ownStat.isSymbolicLink() || !ownStat.isDirectory()) throw new Error("CONTROL_DIRECTORY_REQUIRED");
  const resolved = realpathSync(path);
  const stat = statSync(resolved);
  if (!stat.isDirectory()) throw new Error("CONTROL_DIRECTORY_REQUIRED");
  if (permissions(stat.mode) !== DIRECTORY_MODE) throw new Error("CONTROL_DIRECTORY_PERMISSIONS");
  return resolved;
}

export function ensurePrivateDirectory(path: string): string {
  mkdirSync(path, { mode: DIRECTORY_MODE, recursive: true });
  chmodSync(path, DIRECTORY_MODE);
  return assertPrivateDirectory(path);
}

export function assertPrivateFile(path: string): void {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("CONTROL_FILE_REQUIRED");
  if (permissions(stat.mode) !== FILE_MODE) throw new Error("CONTROL_FILE_PERMISSIONS");
}

function validateRelativePath(value: string): void {
  if (value.length < 1 || value.length > 512 || value.includes("\\") || value.includes("\0") || isAbsolute(value)) {
    throw new Error("INVALID_PATH_REF");
  }
  if (normalize(value) !== value || value.split("/").some((part) => part === "" || part === "." || part === "..")) {
    throw new Error("INVALID_PATH_REF");
  }
}

function assertNoSymlinkSegments(root: string, candidate: string, includeCandidate: boolean): void {
  const parts = relative(root, includeCandidate ? candidate : dirname(candidate)).split(sep).filter((part) => part !== "");
  let current = root;
  for (const part of parts) {
    current = join(current, part);
    if (lstatSync(current).isSymbolicLink()) throw new Error("PATH_REF_SYMLINK");
  }
}

export function resolvePathRef(roots: ControlRoots, ref: PathRef, options: { readonly mustExist?: boolean } = {}): string {
  if (ref.area !== "secrets" && ref.area !== "state" && ref.area !== "control") throw new Error("INVALID_PATH_AREA");
  validateRelativePath(ref.path);
  const root = assertPrivateDirectory(roots[ref.area]);
  const candidate = resolve(root, ref.path);
  const fromRoot = relative(root, candidate);
  if (fromRoot === "" || fromRoot === ".." || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) {
    throw new Error("PATH_REF_ESCAPE");
  }
  if (options.mustExist ?? true) {
    assertNoSymlinkSegments(root, candidate, true);
    assertPrivateFile(candidate);
    const actual = realpathSync(candidate);
    const actualFromRoot = relative(root, actual);
    if (actualFromRoot === "" || actualFromRoot === ".." || actualFromRoot.startsWith(`..${sep}`) || isAbsolute(actualFromRoot)) {
      throw new Error("PATH_REF_ESCAPE");
    }
  } else {
    const parent = dirname(candidate);
    ensurePrivateDirectory(parent);
    assertNoSymlinkSegments(root, candidate, false);
    const actualParent = realpathSync(parent);
    const parentFromRoot = relative(root, actualParent);
    if (parentFromRoot === ".." || parentFromRoot.startsWith(`..${sep}`) || isAbsolute(parentFromRoot)) {
      throw new Error("PATH_REF_ESCAPE");
    }
  }
  return candidate;
}

export function readPrivateUtf8(path: string, maxBytes = 1_048_576): string {
  assertPrivateFile(path);
  const stat = statSync(path);
  if (stat.size > maxBytes) throw new Error("CONTROL_FILE_TOO_LARGE");
  return readFileSync(path, "utf8");
}

export function readJsonFile(path: string, maxBytes = 1_048_576): unknown {
  const source = readPrivateUtf8(path, maxBytes);
  try {
    return JSON.parse(source) as unknown;
  } catch {
    throw new Error("INVALID_JSON_FILE");
  }
}

export function atomicWritePrivateFile(path: string, content: string): void {
  ensurePrivateDirectory(dirname(path));
  const temporary = join(dirname(path), `.${process.pid}-${crypto.randomUUID()}.tmp`);
  const descriptor = openSync(temporary, "wx", FILE_MODE);
  try {
    writeSync(descriptor, content, undefined, "utf8");
    fsyncSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
  chmodSync(temporary, FILE_MODE);
  renameSync(temporary, path);
  const directory = openSync(dirname(path), "r");
  try {
    fsyncSync(directory);
  } finally {
    closeSync(directory);
  }
}

export function atomicWritePrivateJson(path: string, value: unknown): void {
  atomicWritePrivateFile(path, `${JSON.stringify(value)}\n`);
}

export function removePrivateFile(path: string): void {
  if (!existsSync(path)) return;
  assertPrivateFile(path);
  unlinkSync(path);
  const directory = openSync(dirname(path), "r");
  try {
    fsyncSync(directory);
  } finally {
    closeSync(directory);
  }
}

/** Test helper only. Never use this to create production credential stores. */
export function writePrivateFixture(path: string, content: string): void {
  ensurePrivateDirectory(dirname(path));
  writeFileSync(path, content, { mode: FILE_MODE });
  chmodSync(path, FILE_MODE);
}
