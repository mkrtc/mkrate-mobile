import { capabilitySetSchema } from "@mkrate/bridge-protocol";
import {
  canonicalBridgeOrigin,
  sameScope,
  scopeKey,
  type BindingMetadata,
  type BindingScope,
  type CredentialVault,
  type IssuedCredential,
} from "../../src/index.js";
import { atomicWritePrivateJson, readJsonFile } from "./files.js";

interface StoredGeneration {
  readonly metadata: BindingMetadata;
  readonly token: string;
}

interface StoredRecord {
  readonly key: string;
  readonly current: StoredGeneration;
  readonly previous: StoredGeneration | null;
}

interface VaultDocument {
  readonly version: 1;
  revisionCounter: number;
  records: StoredRecord[];
}

export type CredentialGeneration = "current" | "previous";

function requiredString(value: unknown, code: string): string {
  if (typeof value !== "string" || value.length < 1 || value.length > 2048) throw new Error(code);
  return value;
}

function parseMetadata(value: unknown): BindingMetadata {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("VAULT_CORRUPT");
  const record = value as Record<string, unknown>;
  const metadata: BindingMetadata = {
    origin: canonicalBridgeOrigin(requiredString(record.origin, "VAULT_CORRUPT")),
    deploymentId: requiredString(record.deploymentId, "VAULT_CORRUPT"),
    instanceId: requiredString(record.instanceId, "VAULT_CORRUPT"),
    bindingId: requiredString(record.bindingId, "VAULT_CORRUPT"),
    deviceId: requiredString(record.deviceId, "VAULT_CORRUPT"),
    tokenExpiresAtMs: typeof record.tokenExpiresAtMs === "number" && Number.isSafeInteger(record.tokenExpiresAtMs)
      ? record.tokenExpiresAtMs
      : (() => { throw new Error("VAULT_CORRUPT"); })(),
    grantedCapabilities: capabilitySetSchema.parse(record.grantedCapabilities),
    vaultRevision: requiredString(record.vaultRevision, "VAULT_CORRUPT"),
  };
  return metadata;
}

function parseGeneration(value: unknown): StoredGeneration {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("VAULT_CORRUPT");
  const record = value as Record<string, unknown>;
  const token = requiredString(record.token, "VAULT_CORRUPT");
  return { metadata: parseMetadata(record.metadata), token };
}

function parseDocument(value: unknown): VaultDocument {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("VAULT_CORRUPT");
  const source = value as Record<string, unknown>;
  if (source.version !== 1 || !Number.isSafeInteger(source.revisionCounter) || (source.revisionCounter as number) < 0 || !Array.isArray(source.records)) {
    throw new Error("VAULT_CORRUPT");
  }
  const records = source.records.map((entry): StoredRecord => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) throw new Error("VAULT_CORRUPT");
    const record = entry as Record<string, unknown>;
    const current = parseGeneration(record.current);
    const previous = record.previous === null ? null : parseGeneration(record.previous);
    const key = requiredString(record.key, "VAULT_CORRUPT");
    if (key !== scopeKey(current.metadata) || (previous !== null && (!sameScope(current.metadata, previous.metadata) || key !== scopeKey(previous.metadata)))) {
      throw new Error("VAULT_CORRUPT");
    }
    return { key, current, previous };
  });
  if (new Set(records.map((record) => record.key)).size !== records.length) throw new Error("VAULT_CORRUPT");
  return { version: 1, revisionCounter: source.revisionCounter as number, records };
}

/**
 * TEST-ONLY subprocess-persistent vault.
 *
 * It stores plaintext bearer credentials in a coordinator-owned 0700 directory
 * and one 0600, crash-atomic JSON file. It is not Keychain/Keystore, native,
 * hardware-backed, non-exportable, backup-safe, or production storage evidence.
 */
export class TestOnlyPersistentVault implements CredentialVault {
  readonly #path: string;
  #document: VaultDocument;

  constructor(path: string) {
    this.#path = path;
    this.#document = (() => {
      try {
        return parseDocument(readJsonFile(path));
      } catch (error) {
        if (error instanceof Error && (error.message === "ENOENT" || (error as NodeJS.ErrnoException).code === "ENOENT")) {
          return { version: 1, revisionCounter: 0, records: [] };
        }
        throw error;
      }
    })();
  }

  async readMetadata(scope: BindingScope): Promise<BindingMetadata | null> {
    return this.#generation(scope, "current")?.metadata ?? null;
  }

  async withCredential<T>(scope: BindingScope, expectedRevision: string, use: (bindingToken: string) => Promise<T>): Promise<T> {
    const generation = this.#generation(scope, "current");
    if (generation === null || generation.metadata.vaultRevision !== expectedRevision) throw new Error("VAULT_REVISION_MISMATCH");
    return use(generation.token);
  }

  async install(scope: BindingScope, credential: IssuedCredential, expectedRevision: string | null): Promise<BindingMetadata> {
    const key = scopeKey(scope);
    const index = this.#document.records.findIndex((record) => record.key === key);
    const existing = index < 0 ? null : this.#document.records[index] ?? null;
    if ((existing?.current.metadata.vaultRevision ?? null) !== expectedRevision) throw new Error("VAULT_COMPARE_AND_SWAP");
    const revision = `vault-${++this.#document.revisionCounter}`;
    const metadata: BindingMetadata = {
      ...scope,
      origin: canonicalBridgeOrigin(scope.origin),
      tokenExpiresAtMs: credential.tokenExpiresAtMs,
      grantedCapabilities: [...credential.grantedCapabilities],
      vaultRevision: revision,
    };
    const next: StoredRecord = {
      key,
      current: { metadata, token: credential.bindingToken },
      previous: existing?.current ?? null,
    };
    if (index < 0) this.#document.records.push(next);
    else this.#document.records[index] = next;
    this.#commit();
    return metadata;
  }

  async delete(scope: BindingScope, expectedRevision: string | null): Promise<void> {
    const key = scopeKey(scope);
    const index = this.#document.records.findIndex((record) => record.key === key);
    if (index < 0) return;
    const record = this.#document.records[index];
    if (record === undefined) throw new Error("VAULT_CORRUPT");
    if (expectedRevision !== null && record.current.metadata.vaultRevision !== expectedRevision) throw new Error("VAULT_COMPARE_AND_SWAP");
    this.#document.records.splice(index, 1);
    this.#commit();
  }

  async readGenerationMetadata(scope: BindingScope, generation: CredentialGeneration): Promise<BindingMetadata | null> {
    return this.#generation(scope, generation)?.metadata ?? null;
  }

  async withGenerationCredential<T>(scope: BindingScope, generation: CredentialGeneration, use: (bindingToken: string) => Promise<T>): Promise<T> {
    const selected = this.#generation(scope, generation);
    if (selected === null) throw new Error("CREDENTIAL_GENERATION_MISSING");
    return use(selected.token);
  }

  counts(): { readonly bindings: number; readonly previousGenerations: number } {
    return {
      bindings: this.#document.records.length,
      previousGenerations: this.#document.records.filter((record) => record.previous !== null).length,
    };
  }

  #generation(scope: BindingScope, generation: CredentialGeneration): StoredGeneration | null {
    const record = this.#document.records.find((candidate) => candidate.key === scopeKey(scope));
    return record?.[generation] ?? null;
  }

  #commit(): void {
    atomicWritePrivateJson(this.#path, this.#document);
  }
}
