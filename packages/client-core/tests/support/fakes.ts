import {
  parseBridgeMessage,
  serializeBridgeMessage,
  type BridgeMessage,
  type CommandCapability,
  type TimelineEvent,
} from "@mkrate/bridge-protocol";
import {
  scopeKey,
  type BindingMetadata,
  type BindingScope,
  type BridgeTransportConnection,
  type BridgeTransportFactory,
  type BridgeTransportObserver,
  type ClientLogRecord,
  type ClientLogger,
  type CredentialVault,
  type IdSource,
  type IssuedCredential,
  type LogLevel,
  type ReplicaAppendResult,
  type ReplicaSessionMetadata,
  type ReplicaStore,
  type Scheduler,
  type SnapshotMutation,
} from "../../src/index.js";

export function testId(seed: number): string {
  const bytes = new Uint8Array(16);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = (seed + index) & 0xff;
  return Buffer.from(bytes).toString("base64url");
}

export class SequenceIds implements IdSource {
  #next = 1;
  next(): string {
    return testId(this.#next++);
  }
}

export class FakeScheduler implements Scheduler {
  #now = 1_000_000;
  #nextHandle = 1;
  readonly #tasks = new Map<number, { at: number; callback: () => void }>();

  now(): number { return this.#now; }
  set(delayMs: number, callback: () => void): unknown {
    const handle = this.#nextHandle++;
    this.#tasks.set(handle, { at: this.#now + delayMs, callback });
    return handle;
  }
  clear(handle: unknown): void {
    if (typeof handle === "number") this.#tasks.delete(handle);
  }
  advance(ms: number): void {
    const end = this.#now + ms;
    while (true) {
      const next = [...this.#tasks.entries()].filter(([, task]) => task.at <= end).sort((left, right) => left[1].at - right[1].at)[0];
      if (next === undefined) break;
      this.#tasks.delete(next[0]);
      this.#now = next[1].at;
      next[1].callback();
    }
    this.#now = end;
  }
}

export class RecordingLogger implements ClientLogger {
  readonly entries: Array<{ level: LogLevel; record: ClientLogRecord }> = [];
  write(level: LogLevel, record: ClientLogRecord): void {
    this.entries.push({ level, record });
  }
}

class FakeConnection implements BridgeTransportConnection {
  readonly sent: BridgeMessage[] = [];
  readonly rawSent: string[] = [];
  closed: { code: number; reason: string } | null = null;
  failSend = false;
  readonly observer: BridgeTransportObserver;

  constructor(observer: BridgeTransportObserver) {
    this.observer = observer;
  }

  send(frame: string): void {
    if (this.failSend) throw new Error("planned send failure");
    this.rawSent.push(frame);
    this.sent.push(parseBridgeMessage(frame));
  }

  close(code: number, reason: string): void {
    this.closed = { code, reason };
  }

  server(message: BridgeMessage): void {
    this.observer.onFrame(serializeBridgeMessage(message));
  }

  raw(frame: string): void {
    this.observer.onFrame(frame);
  }

  serverClose(code = 1006): void {
    this.observer.onClose(code);
  }
}

export class FakeTransportFactory implements BridgeTransportFactory {
  readonly connections: FakeConnection[] = [];
  readonly opens: Array<{ origin: string; endpoint: string; epoch: number }> = [];
  failuresRemaining = 0;

  async open(origin: string, endpoint: string, observer: BridgeTransportObserver): Promise<FakeConnection> {
    this.opens.push({ origin, endpoint, epoch: observer.connectionEpoch });
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      throw new Error("planned transport open failure");
    }
    const connection = new FakeConnection(observer);
    this.connections.push(connection);
    return connection;
  }

  get current(): FakeConnection {
    const connection = this.connections.at(-1);
    if (connection === undefined) throw new Error("No fake connection exists");
    return connection;
  }
}

export interface DeferredGate {
  readonly promise: Promise<void>;
  release(): void;
}

export function gate(): DeferredGate {
  let release!: () => void;
  return { promise: new Promise<void>((resolve) => { release = resolve; }), release };
}

interface SecretRecord {
  metadata: BindingMetadata;
  token: string;
}

export class TestVault implements CredentialVault {
  readonly records = new Map<string, SecretRecord>();
  readGate: DeferredGate | null = null;
  credentialGate: DeferredGate | null = null;
  installGate: DeferredGate | null = null;
  deleteGate: DeferredGate | null = null;
  installs = 0;
  deletes = 0;

  async readMetadata(scope: BindingScope): Promise<BindingMetadata | null> {
    if (this.readGate !== null) await this.readGate.promise;
    return this.records.get(scopeKey(scope))?.metadata ?? null;
  }

  async withCredential<T>(scope: BindingScope, expectedRevision: string, use: (bindingToken: string) => Promise<T>): Promise<T> {
    if (this.credentialGate !== null) await this.credentialGate.promise;
    const record = this.records.get(scopeKey(scope));
    if (record === undefined || record.metadata.vaultRevision !== expectedRevision) throw new Error("vault revision mismatch");
    return use(record.token);
  }

  async install(scope: BindingScope, credential: IssuedCredential, expectedRevision: string | null): Promise<BindingMetadata> {
    this.installs += 1;
    if (this.installGate !== null) await this.installGate.promise;
    const key = scopeKey(scope);
    const existing = this.records.get(key);
    if ((existing?.metadata.vaultRevision ?? null) !== expectedRevision) throw new Error("vault compare-and-swap failed");
    const metadata: BindingMetadata = {
      ...scope,
      tokenExpiresAtMs: credential.tokenExpiresAtMs,
      grantedCapabilities: [...credential.grantedCapabilities],
      vaultRevision: `revision-${this.installs}`,
    };
    this.records.set(key, { metadata, token: credential.bindingToken });
    return metadata;
  }

  async delete(scope: BindingScope, expectedRevision: string | null): Promise<void> {
    this.deletes += 1;
    if (this.deleteGate !== null) await this.deleteGate.promise;
    const key = scopeKey(scope);
    const existing = this.records.get(key);
    if (existing !== undefined && expectedRevision !== null && existing.metadata.vaultRevision !== expectedRevision) throw new Error("vault delete compare-and-swap failed");
    this.records.delete(key);
  }

  seed(scope: BindingScope, token: string, capabilities: readonly CommandCapability[], expiresAtMs: number): BindingMetadata {
    const metadata: BindingMetadata = { ...scope, tokenExpiresAtMs: expiresAtMs, grantedCapabilities: [...capabilities], vaultRevision: "seed-1" };
    this.records.set(scopeKey(scope), { metadata, token });
    return metadata;
  }
}

interface ReplicaRecord {
  metadata: ReplicaSessionMetadata;
  events: TimelineEvent[];
}

export class TestReplica implements ReplicaStore {
  readonly sessions = new Map<string, ReplicaRecord>();
  readonly resyncReasons: Array<{ key: string; reason: string }> = [];
  clearGate: DeferredGate | null = null;
  failSnapshot = false;
  failAppend = false;
  failMark = false;
  clears = 0;
  #generation = 0;

  #key(scope: BindingScope, sessionId: string): string { return `${scopeKey(scope)}|${sessionId}`; }

  async readSession(scope: BindingScope, sessionId: string): Promise<ReplicaSessionMetadata | null> {
    return this.sessions.get(this.#key(scope, sessionId))?.metadata ?? null;
  }

  async replaceSnapshot(mutation: SnapshotMutation): Promise<ReplicaSessionMetadata> {
    if (this.failSnapshot) throw new Error("planned snapshot failure");
    const metadata: ReplicaSessionMetadata = { throughCursor: mutation.throughCursor, resyncRequired: false, generation: `generation-${++this.#generation}` };
    this.sessions.set(this.#key(mutation.scope, mutation.session.sessionId), { metadata, events: [...mutation.events] });
    return metadata;
  }

  async append(mutation: { readonly scope: BindingScope; readonly sessionId: string; readonly expectedAfterCursor: string | null; readonly events: readonly TimelineEvent[] }): Promise<ReplicaAppendResult> {
    if (this.failAppend) throw new Error("planned append failure");
    const key = this.#key(mutation.scope, mutation.sessionId);
    const record = this.sessions.get(key) ?? { metadata: { throughCursor: mutation.expectedAfterCursor, resyncRequired: false, generation: `generation-${++this.#generation}` }, events: [] };
    if (record.metadata.resyncRequired || record.metadata.throughCursor !== mutation.expectedAfterCursor) return { kind: "conflict", reason: "cursor-conflict" };
    let cursor = record.metadata.throughCursor === null ? null : BigInt(record.metadata.throughCursor);
    for (const event of mutation.events) {
      if (record.events.some((existing) => existing.eventId === event.eventId && JSON.stringify(existing) === JSON.stringify(event))) continue;
      if (record.events.some((existing) => existing.eventId === event.eventId)) return { kind: "conflict", reason: "event-conflict" };
      const next = BigInt(event.cursor);
      if (cursor !== null && next !== cursor + 1n) return { kind: "conflict", reason: next <= cursor ? "stale" : "gap" };
      cursor = next;
      record.events.push(event);
    }
    const throughCursor = cursor?.toString() ?? mutation.expectedAfterCursor ?? "0";
    record.metadata = { ...record.metadata, throughCursor };
    this.sessions.set(key, record);
    return { kind: mutation.events.length === 0 ? "duplicate" : "committed", throughCursor };
  }

  async markResyncRequired(scope: BindingScope, sessionId: string, reason: string): Promise<void> {
    if (this.failMark) throw new Error("planned resync marker failure");
    const key = this.#key(scope, sessionId);
    const record = this.sessions.get(key) ?? { metadata: { throughCursor: null, resyncRequired: false, generation: `generation-${++this.#generation}` }, events: [] };
    record.metadata = { ...record.metadata, resyncRequired: true };
    this.sessions.set(key, record);
    this.resyncReasons.push({ key, reason });
  }

  async clearBinding(scope: BindingScope): Promise<void> {
    this.clears += 1;
    if (this.clearGate !== null) await this.clearGate.promise;
    const prefix = `${scopeKey(scope)}|`;
    for (const key of this.sessions.keys()) if (key.startsWith(prefix)) this.sessions.delete(key);
  }
}

export async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}
