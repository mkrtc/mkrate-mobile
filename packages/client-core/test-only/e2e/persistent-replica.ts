import { timelineEventSchema, type TimelineEvent } from "@mkrate/bridge-protocol";
import {
  scopeKey,
  type AppendMutation,
  type BindingScope,
  type ReplicaAppendResult,
  type ReplicaSessionMetadata,
  type ReplicaStore,
  type SessionDescriptor,
  type SnapshotMutation,
} from "../../src/index.js";
import { atomicWritePrivateJson, readJsonFile } from "./files.js";

interface ReplicaRecord {
  readonly key: string;
  readonly scopeKey: string;
  readonly sessionId: string;
  session: SessionDescriptor | null;
  events: TimelineEvent[];
  metadata: ReplicaSessionMetadata;
  truncatedBefore: boolean;
  resyncReason: string | null;
}

interface ReplicaDocument {
  readonly version: 1;
  generationCounter: number;
  corruptNextCursor: boolean;
  records: ReplicaRecord[];
}

function parseString(value: unknown): string {
  if (typeof value !== "string" || value.length < 1 || value.length > 4096) throw new Error("REPLICA_CORRUPT");
  return value;
}

function parseNullableString(value: unknown): string | null {
  return value === null ? null : parseString(value);
}

function parseSession(value: unknown): SessionDescriptor | null {
  if (value === null) return null;
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("REPLICA_CORRUPT");
  const source = value as Record<string, unknown>;
  if (typeof source.updatedAtMs !== "number" || !Number.isSafeInteger(source.updatedAtMs)) throw new Error("REPLICA_CORRUPT");
  return {
    sessionId: parseString(source.sessionId),
    workspaceId: parseNullableString(source.workspaceId),
    title: parseString(source.title),
    status: parseString(source.status),
    updatedAtMs: source.updatedAtMs,
  };
}

function parseMetadata(value: unknown): ReplicaSessionMetadata {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("REPLICA_CORRUPT");
  const source = value as Record<string, unknown>;
  if (typeof source.resyncRequired !== "boolean") throw new Error("REPLICA_CORRUPT");
  return {
    throughCursor: parseNullableString(source.throughCursor),
    resyncRequired: source.resyncRequired,
    generation: parseString(source.generation),
  };
}

function parseDocument(value: unknown): ReplicaDocument {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("REPLICA_CORRUPT");
  const source = value as Record<string, unknown>;
  if (source.version !== 1 || !Number.isSafeInteger(source.generationCounter) || (source.generationCounter as number) < 0 || typeof source.corruptNextCursor !== "boolean" || !Array.isArray(source.records)) {
    throw new Error("REPLICA_CORRUPT");
  }
  const records = source.records.map((entry): ReplicaRecord => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) throw new Error("REPLICA_CORRUPT");
    const record = entry as Record<string, unknown>;
    if (!Array.isArray(record.events) || typeof record.truncatedBefore !== "boolean") throw new Error("REPLICA_CORRUPT");
    const parsed: ReplicaRecord = {
      key: parseString(record.key),
      scopeKey: parseString(record.scopeKey),
      sessionId: parseString(record.sessionId),
      session: parseSession(record.session),
      events: record.events.map((event) => timelineEventSchema.parse(event)),
      metadata: parseMetadata(record.metadata),
      truncatedBefore: record.truncatedBefore,
      resyncReason: parseNullableString(record.resyncReason),
    };
    if (parsed.key !== `${parsed.scopeKey}|${parsed.sessionId}` || (parsed.session !== null && parsed.session.sessionId !== parsed.sessionId)) {
      throw new Error("REPLICA_CORRUPT");
    }
    return parsed;
  });
  if (new Set(records.map((record) => record.key)).size !== records.length) throw new Error("REPLICA_CORRUPT");
  return { version: 1, generationCounter: source.generationCounter as number, corruptNextCursor: source.corruptNextCursor, records };
}

function missingDocument(): ReplicaDocument {
  return { version: 1, generationCounter: 0, corruptNextCursor: false, records: [] };
}

function nextCursor(cursor: string | null): string {
  return (BigInt(cursor ?? "0") + 1n).toString();
}

/**
 * TEST-ONLY subprocess-persistent replica.
 *
 * Each mutation is one crash-atomic 0600 JSON replacement in a coordinator-
 * owned 0700 directory. It is not an encrypted/native production database and
 * does not establish mobile device durability, backup, or at-rest guarantees.
 */
export class TestOnlyPersistentReplica implements ReplicaStore {
  readonly #path: string;
  #document: ReplicaDocument;

  constructor(path: string) {
    this.#path = path;
    this.#document = (() => {
      try {
        return parseDocument(readJsonFile(path, 16 * 1024 * 1024));
      } catch (error) {
        if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") return missingDocument();
        throw error;
      }
    })();
  }

  async readSession(scope: BindingScope, sessionId: string): Promise<ReplicaSessionMetadata | null> {
    return this.#record(scope, sessionId)?.metadata ?? null;
  }

  async replaceSnapshot(mutation: SnapshotMutation): Promise<ReplicaSessionMetadata> {
    const key = this.#key(mutation.scope, mutation.session.sessionId);
    const metadata: ReplicaSessionMetadata = {
      throughCursor: mutation.throughCursor,
      resyncRequired: false,
      generation: `replica-${++this.#document.generationCounter}`,
    };
    const record: ReplicaRecord = {
      key,
      scopeKey: scopeKey(mutation.scope),
      sessionId: mutation.session.sessionId,
      session: { ...mutation.session },
      events: mutation.events.map((event) => timelineEventSchema.parse(event)),
      metadata,
      truncatedBefore: mutation.truncatedBefore,
      resyncReason: null,
    };
    const index = this.#document.records.findIndex((candidate) => candidate.key === key);
    if (index < 0) this.#document.records.push(record);
    else this.#document.records[index] = record;
    this.#commit();
    return metadata;
  }

  async append(mutation: AppendMutation): Promise<ReplicaAppendResult> {
    const key = this.#key(mutation.scope, mutation.sessionId);
    let record = this.#document.records.find((candidate) => candidate.key === key);
    if (record === undefined) {
      record = {
        key,
        scopeKey: scopeKey(mutation.scope),
        sessionId: mutation.sessionId,
        session: null,
        events: [],
        metadata: {
          throughCursor: mutation.expectedAfterCursor,
          resyncRequired: false,
          generation: `replica-${++this.#document.generationCounter}`,
        },
        truncatedBefore: false,
        resyncReason: null,
      };
      this.#document.records.push(record);
    }
    if (this.#document.corruptNextCursor) {
      this.#document.corruptNextCursor = false;
      record.metadata = { ...record.metadata, throughCursor: nextCursor(record.metadata.throughCursor) };
      this.#commit();
    }
    if (record.metadata.resyncRequired || record.metadata.throughCursor !== mutation.expectedAfterCursor) {
      return { kind: "conflict", reason: "cursor-conflict" };
    }

    let cursor = record.metadata.throughCursor;
    let changed = false;
    for (const source of mutation.events) {
      const event = timelineEventSchema.parse(source);
      const sameId = record.events.find((existing) => existing.eventId === event.eventId);
      if (sameId !== undefined) {
        if (JSON.stringify(sameId) !== JSON.stringify(event)) return { kind: "conflict", reason: "event-conflict" };
        continue;
      }
      const expected = nextCursor(cursor);
      if (event.cursor !== expected) return { kind: "conflict", reason: BigInt(event.cursor) <= BigInt(cursor ?? "0") ? "stale" : "gap" };
      record.events.push(event);
      cursor = event.cursor;
      changed = true;
    }
    record.metadata = { ...record.metadata, throughCursor: cursor };
    this.#commit();
    return { kind: changed ? "committed" : "duplicate", throughCursor: cursor ?? mutation.expectedAfterCursor ?? "0" };
  }

  async markResyncRequired(scope: BindingScope, sessionId: string, reason: string): Promise<void> {
    const key = this.#key(scope, sessionId);
    let record = this.#document.records.find((candidate) => candidate.key === key);
    if (record === undefined) {
      record = {
        key,
        scopeKey: scopeKey(scope),
        sessionId,
        session: null,
        events: [],
        metadata: { throughCursor: null, resyncRequired: true, generation: `replica-${++this.#document.generationCounter}` },
        truncatedBefore: false,
        resyncReason: reason,
      };
      this.#document.records.push(record);
    } else {
      record.metadata = { ...record.metadata, resyncRequired: true };
      record.resyncReason = reason;
    }
    this.#commit();
  }

  async clearBinding(scope: BindingScope): Promise<void> {
    const prefix = `${scopeKey(scope)}|`;
    this.#document.records = this.#document.records.filter((record) => !record.key.startsWith(prefix));
    this.#commit();
  }

  armCorruptNextCursor(): void {
    this.#document.corruptNextCursor = true;
    this.#commit();
  }

  status(scope: BindingScope | null, sessionId: string | null): {
    readonly eventCount: number;
    readonly throughCursor: string | null;
    readonly resyncRequired: boolean;
    readonly truncatedBefore: boolean;
  } {
    if (scope === null || sessionId === null) return { eventCount: 0, throughCursor: null, resyncRequired: false, truncatedBefore: false };
    const record = this.#record(scope, sessionId);
    return record === undefined
      ? { eventCount: 0, throughCursor: null, resyncRequired: false, truncatedBefore: false }
      : {
          eventCount: record.events.length,
          throughCursor: record.metadata.throughCursor,
          resyncRequired: record.metadata.resyncRequired,
          truncatedBefore: record.truncatedBefore,
        };
  }

  #key(scope: BindingScope, sessionId: string): string {
    return `${scopeKey(scope)}|${sessionId}`;
  }

  #record(scope: BindingScope, sessionId: string): ReplicaRecord | undefined {
    return this.#document.records.find((candidate) => candidate.key === this.#key(scope, sessionId));
  }

  #commit(): void {
    atomicWritePrivateJson(this.#path, this.#document);
  }
}
