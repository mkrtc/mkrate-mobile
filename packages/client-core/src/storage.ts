import type { TimelineEvent } from "@mkrate/bridge-protocol";
import type { BindingMetadata, BindingScope, IssuedCredential } from "./model.js";

/**
 * Platform boundary. Resolving a mutation promise means the mutation is
 * durably committed, not queued in memory. No implementation is shipped here.
 */
export interface CredentialVault {
  readMetadata(scope: BindingScope): Promise<BindingMetadata | null>;
  withCredential<T>(
    scope: BindingScope,
    expectedRevision: string,
    use: (bindingToken: string) => Promise<T>,
  ): Promise<T>;
  install(
    scope: BindingScope,
    credential: IssuedCredential,
    expectedRevision: string | null,
  ): Promise<BindingMetadata>;
  delete(scope: BindingScope, expectedRevision: string | null): Promise<void>;
}

export interface SessionDescriptor {
  readonly sessionId: string;
  readonly workspaceId: string | null;
  readonly title: string;
  readonly status: string;
  readonly updatedAtMs: number;
}

export interface SnapshotMutation {
  readonly scope: BindingScope;
  readonly session: SessionDescriptor;
  readonly events: readonly TimelineEvent[];
  readonly throughCursor: string;
  readonly truncatedBefore: boolean;
}

export interface AppendMutation {
  readonly scope: BindingScope;
  readonly sessionId: string;
  readonly expectedAfterCursor: string | null;
  readonly events: readonly TimelineEvent[];
}

export interface ReplicaSessionMetadata {
  readonly throughCursor: string | null;
  readonly resyncRequired: boolean;
  readonly generation: string;
}

export type ReplicaAppendResult =
  | { readonly kind: "committed"; readonly throughCursor: string }
  | { readonly kind: "duplicate"; readonly throughCursor: string }
  | { readonly kind: "conflict"; readonly reason: "gap" | "stale" | "event-conflict" | "cursor-conflict" };

/**
 * Durable, tuple-scoped replica boundary. Every mutating method is one atomic
 * transaction and resolves only after commit. Implementations must never
 * silently clear resyncRequired except through replaceSnapshot.
 */
export interface ReplicaStore {
  readSession(scope: BindingScope, sessionId: string): Promise<ReplicaSessionMetadata | null>;
  replaceSnapshot(mutation: SnapshotMutation): Promise<ReplicaSessionMetadata>;
  append(mutation: AppendMutation): Promise<ReplicaAppendResult>;
  markResyncRequired(scope: BindingScope, sessionId: string, reason: string): Promise<void>;
  clearBinding(scope: BindingScope): Promise<void>;
}
