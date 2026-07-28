// Injected credential storage. Production docs (../docs/credentials.md) require
// platform secure storage (Keychain/Keystore); this package only ships a
// memory-only test implementation and never persists a vault to disk itself.

import type { CommandCapability } from "@mkrate/bridge-protocol";

export interface StoredBinding {
  readonly deploymentId: string;
  readonly instanceId: string;
  readonly bindingId: string;
  readonly bindingToken: string;
  readonly tokenExpiresAtMs: number;
  readonly grantedCapabilities: readonly CommandCapability[];
}

export interface CredentialVault {
  get(bindingId: string): Promise<StoredBinding | undefined>;
  put(binding: StoredBinding): Promise<void>;
  delete(bindingId: string): Promise<void>;
  list(): Promise<readonly StoredBinding[]>;
}

/**
 * Test/reference vault. Holds tokens only in process memory, never writes
 * them to a file, log, or any package state artifact.
 */
export class MemoryCredentialVault implements CredentialVault {
  readonly #bindings = new Map<string, StoredBinding>();

  async get(bindingId: string): Promise<StoredBinding | undefined> {
    return this.#bindings.get(bindingId);
  }

  async put(binding: StoredBinding): Promise<void> {
    this.#bindings.set(binding.bindingId, binding);
  }

  async delete(bindingId: string): Promise<void> {
    this.#bindings.delete(bindingId);
  }

  async list(): Promise<readonly StoredBinding[]> {
    return Array.from(this.#bindings.values());
  }
}
