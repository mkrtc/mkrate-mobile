import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import {
  BRIDGE_PROTOCOL_EPOCH,
  BRIDGE_PROTOCOL_VERSION,
  parsePairingQrPayload,
  type CommandPayload,
  type CommandResultBody,
} from "../packages/client-core/test-only/e2e/protocol.js";
import {
  BridgeClientCore,
  ClientCoreError,
  canonicalBridgeOrigin,
  type BindingMetadata,
  type BindingScope,
  type CredentialVault,
  type IssuedCredential,
} from "../packages/client-core/src/index.js";
import {
  assertPrivateDirectory,
  assertPrivateFile,
  atomicWritePrivateJson,
  readJsonFile,
  removePrivateFile,
  resolvePathRef,
  type ControlRoots,
  type PathRef,
} from "../packages/client-core/test-only/e2e/files.js";
import { TestOnlyNodeWssFactory } from "../packages/client-core/test-only/e2e/node-wss.js";
import {
  CommandReconciliationError,
  TestOnlyPersistentCommandReconciliation,
  type ReconciledCommand,
  type ReconciliationMode,
} from "../packages/client-core/test-only/e2e/persistent-command.js";
import { TestOnlyPersistentReplica } from "../packages/client-core/test-only/e2e/persistent-replica.js";
import {
  TestOnlyPersistentVault,
  type CredentialGeneration,
} from "../packages/client-core/test-only/e2e/persistent-vault.js";

const MAX_CONTROL_LINE_BYTES = 64 * 1024;
const DRIVER_VERSION = 1 as const;
const EXPECTED_PROTOCOL = Object.freeze({
  packageName: "@mkrate/bridge-protocol",
  packageVersion: "1.0.1",
  epoch: "mkrate-bridge/v1",
  protocolVersion: 1,
  artifactSha256: "9ec050cfe35d8fdc960e2e6a345e2268bb59be655a0ff031c1f999dc7b14d637",
  fixtureSetSha256: "b0322b8ecdfe84d546f1262bd56b5bb674da1690de06694eebfcab25e1f715f2",
});

const OPERATIONS = [
  "driver.ready",
  "mobile.pairing.request",
  "mobile.pairing.await-approved",
  "mobile.auth",
  "transport.disconnect",
  "transport.reconnect",
  "driver.state",
  "fault.arm",
  "driver.stop",
  "mobile.command",
  "mobile.timeline.await",
  "mobile.replica.replace",
  "mobile.credential.rotate",
  "mobile.credential.auth-probe",
  "mobile.credential.rotate-ack",
  "mobile.revocation.await",
] as const;

type Operation = (typeof OPERATIONS)[number];
type DriverStateName = "negotiated" | "paired" | "authenticated" | "resync-required" | "disconnected" | "revoked" | "stopped";
type ErrorCode =
  | "INVALID_REQUEST"
  | "UNKNOWN_OPERATION"
  | "NOT_READY"
  | "INVALID_STATE"
  | "INVALID_PATH_REF"
  | "CONTROL_PERMISSIONS"
  | "PROTOCOL_MISMATCH"
  | "TLS_FAILED"
  | "TIMEOUT"
  | "ALIAS_UNAVAILABLE"
  | "NOT_FOUND"
  | "RESYNC_REQUIRED"
  | "DELIVERY_UNKNOWN"
  | "UNAVAILABLE"
  | "AUTH_REJECTED"
  | "INTERNAL_FAILURE";

interface RequestEnvelope {
  readonly v: 1;
  readonly id: string;
  readonly op: Operation;
  readonly args: Record<string, unknown>;
}

interface PersistedDriverState {
  readonly version: 1;
  readonly deviceId: string;
  readonly scope: BindingScope | null;
  readonly primaryWorkspaceId: string | null;
  readonly primarySessionId: string | null;
  readonly revoked: boolean;
}

class DriverFailure extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.name = "DriverFailure";
    this.code = code;
  }
}

function exactObject(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new DriverFailure("INVALID_REQUEST");
  const record = value as Record<string, unknown>;
  const actual = Object.keys(record).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) throw new DriverFailure("INVALID_REQUEST");
  return record;
}

function safeString(value: unknown, maxLength = 256): string {
  if (typeof value !== "string" || value.length < 1 || value.length > maxLength || !/^[A-Za-z0-9._:@/+\-=]+$/.test(value)) {
    throw new DriverFailure("INVALID_REQUEST");
  }
  return value;
}

function timeoutMs(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 120_000) throw new DriverFailure("INVALID_REQUEST");
  return value;
}

function uint(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new DriverFailure("INVALID_REQUEST");
  return value;
}

function opaqueId(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");
}

function reconciliationMode(value: unknown): ReconciliationMode {
  if (value !== "fresh" && value !== "begin" && value !== "same" && value !== "conflict") throw new DriverFailure("INVALID_REQUEST");
  return value;
}

function parsePathRef(value: unknown): PathRef {
  const record = exactObject(value, ["area", "path"]);
  if (record.area !== "secrets" && record.area !== "state" && record.area !== "control") throw new DriverFailure("INVALID_PATH_REF");
  if (typeof record.path !== "string") throw new DriverFailure("INVALID_PATH_REF");
  return { area: record.area, path: record.path };
}

function parseEnvelope(value: unknown): RequestEnvelope {
  const record = exactObject(value, ["v", "id", "op", "args"]);
  if (record.v !== DRIVER_VERSION) throw new DriverFailure("INVALID_REQUEST");
  const id = safeString(record.id, 128);
  if (typeof record.op !== "string" || !OPERATIONS.includes(record.op as Operation)) throw new DriverFailure("UNKNOWN_OPERATION");
  if (typeof record.args !== "object" || record.args === null || Array.isArray(record.args)) throw new DriverFailure("INVALID_REQUEST");
  return { v: DRIVER_VERSION, id, op: record.op as Operation, args: record.args as Record<string, unknown> };
}

function parsePersistedState(value: unknown): PersistedDriverState {
  const record = exactObject(value, ["version", "deviceId", "scope", "primaryWorkspaceId", "primarySessionId", "revoked"]);
  if (record.version !== 1 || typeof record.revoked !== "boolean") throw new DriverFailure("INTERNAL_FAILURE");
  const nullableAlias = (entry: unknown): string | null => entry === null ? null : safeString(entry, 128);
  let scope: BindingScope | null = null;
  if (record.scope !== null) {
    const source = exactObject(record.scope, ["origin", "deploymentId", "instanceId", "bindingId", "deviceId"]);
    scope = {
      origin: canonicalBridgeOrigin(safeString(source.origin, 2048)),
      deploymentId: safeString(source.deploymentId),
      instanceId: safeString(source.instanceId),
      bindingId: safeString(source.bindingId),
      deviceId: safeString(source.deviceId),
    };
  }
  const deviceId = safeString(record.deviceId);
  if (scope !== null && scope.deviceId !== deviceId) throw new DriverFailure("INTERNAL_FAILURE");
  return {
    version: 1,
    deviceId,
    scope,
    primaryWorkspaceId: nullableAlias(record.primaryWorkspaceId),
    primarySessionId: nullableAlias(record.primarySessionId),
    revoked: record.revoked,
  };
}

function errorCode(error: unknown): ErrorCode {
  if (error instanceof DriverFailure) return error.code;
  if (error instanceof CommandReconciliationError) {
    return error.code === "INVALID_STATE" ? "INVALID_STATE" : "INTERNAL_FAILURE";
  }
  if (error instanceof ClientCoreError) {
    if (error.code === "RESYNC_REQUIRED") return "RESYNC_REQUIRED";
    if (error.code === "NOT_AUTHENTICATED" || error.code === "NOT_NEGOTIATED" || error.code === "CREDENTIAL_MISSING") return "INVALID_STATE";
    if (error.code === "TOKEN_REVOKED" || error.code === "TOKEN_EXPIRED") return "AUTH_REJECTED";
  }
  if (error instanceof Error) {
    if (error.message === "CONTROL_DIRECTORY_PERMISSIONS" || error.message === "CONTROL_FILE_PERMISSIONS") return "CONTROL_PERMISSIONS";
    if (error.message.includes("PATH_REF") || error.message.includes("CONTROL_FILE")) return "INVALID_PATH_REF";
    if (error.message === "TLS_OR_WSS_OPEN_FAILED" || error.message === "WSS_TARGET_REJECTED") return "TLS_FAILED";
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "NOT_FOUND";
  }
  return "INTERNAL_FAILURE";
}

async function within<T>(promise: Promise<T>, durationMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new DriverFailure("TIMEOUT")), durationMs);
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function waitUntil(predicate: () => boolean | Promise<boolean>, durationMs: number): Promise<void> {
  const started = Date.now();
  while (!(await predicate())) {
    if (Date.now() - started >= durationMs) throw new DriverFailure("TIMEOUT");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

class GenerationVaultView implements CredentialVault {
  readonly #vault: TestOnlyPersistentVault;
  readonly #generation: CredentialGeneration;
  constructor(vault: TestOnlyPersistentVault, generation: CredentialGeneration) {
    this.#vault = vault;
    this.#generation = generation;
  }
  readMetadata(scope: BindingScope): Promise<BindingMetadata | null> {
    return this.#vault.readGenerationMetadata(scope, this.#generation);
  }
  async withCredential<T>(scope: BindingScope, expectedRevision: string, use: (bindingToken: string) => Promise<T>): Promise<T> {
    const metadata = await this.#vault.readGenerationMetadata(scope, this.#generation);
    if (metadata === null || metadata.vaultRevision !== expectedRevision) throw new Error("VAULT_REVISION_MISMATCH");
    return this.#vault.withGenerationCredential(scope, this.#generation, use);
  }
  install(_scope: BindingScope, _credential: IssuedCredential, _expectedRevision: string | null): Promise<BindingMetadata> {
    return Promise.reject(new Error("READ_ONLY_GENERATION_VIEW"));
  }
  delete(_scope: BindingScope, _expectedRevision: string | null): Promise<void> {
    return Promise.reject(new Error("READ_ONLY_GENERATION_VIEW"));
  }
}

class MobileE2eDriver {
  readonly #roots: ControlRoots;
  readonly #driverStatePath: string;
  readonly #vaultPath: string;
  readonly #replicaPath: string;
  readonly #ackPath: string;
  readonly #commandPath: string;
  readonly #processInstanceId = opaqueId();
  #persisted: PersistedDriverState;
  #state: DriverStateName = "stopped";
  #bridgeUrl: string | null = null;
  #caCertPath: string | null = null;
  #vault: TestOnlyPersistentVault | null = null;
  #replica: TestOnlyPersistentReplica | null = null;
  #commands: TestOnlyPersistentCommandReconciliation | null = null;
  #transport: TestOnlyNodeWssFactory | null = null;
  #core: BridgeClientCore | null = null;
  #pairing: Promise<BindingMetadata> | null = null;
  #subscriptionPrimary = false;
  #stopping = false;

  constructor(controlRoot: string) {
    const root = assertPrivateDirectory(controlRoot);
    this.#roots = {
      control: assertPrivateDirectory(join(root, "control")),
      secrets: assertPrivateDirectory(join(root, "secrets")),
      state: assertPrivateDirectory(join(root, "state")),
    };
    this.#driverStatePath = join(this.#roots.state, "mobile-driver.json");
    this.#vaultPath = join(this.#roots.secrets, "mobile-vault.json");
    this.#replicaPath = join(this.#roots.state, "mobile-replica.json");
    this.#ackPath = join(this.#roots.state, "mobile-pending-rotation-ack.json");
    this.#commandPath = join(this.#roots.state, "mobile-command-reconciliation.json");
    this.#persisted = this.#loadDriverState();
  }

  get stopping(): boolean { return this.#stopping; }

  async dispatch(request: RequestEnvelope): Promise<Record<string, unknown>> {
    switch (request.op) {
      case "driver.ready": return this.#ready(request.args);
      case "mobile.pairing.request": return this.#pairingRequest(request.args);
      case "mobile.pairing.await-approved": return this.#pairingAwait(request.args);
      case "mobile.auth": return this.#authenticate(request.args);
      case "transport.disconnect": return this.#disconnect(request.args);
      case "transport.reconnect": return this.#reconnect(request.args);
      case "driver.state": return this.#driverState(request.args);
      case "fault.arm": return this.#armFault(request.args);
      case "driver.stop": return this.#stop(request.args);
      case "mobile.command": return this.#command(request.args);
      case "mobile.timeline.await": return this.#timelineAwait(request.args);
      case "mobile.replica.replace": return this.#replaceReplica(request.args);
      case "mobile.credential.rotate": return this.#rotate(request.args);
      case "mobile.credential.auth-probe": return this.#authProbe(request.args);
      case "mobile.credential.rotate-ack": return this.#rotationAck(request.args);
      case "mobile.revocation.await": return this.#revocationAwait(request.args);
    }
  }

  async #ready(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["bridgeUrl", "tlsServerName", "caCertRef", "protocol"]);
    if (this.#core !== null || input.tlsServerName !== "bridge.localhost") throw new DriverFailure("INVALID_STATE");
    const bridgeUrl = canonicalBridgeOrigin(safeString(input.bridgeUrl, 2048));
    if (new URL(bridgeUrl).hostname !== "bridge.localhost") throw new DriverFailure("TLS_FAILED");
    const protocol = exactObject(input.protocol, Object.keys(EXPECTED_PROTOCOL));
    for (const [key, expected] of Object.entries(EXPECTED_PROTOCOL)) if (protocol[key] !== expected) throw new DriverFailure("PROTOCOL_MISMATCH");
    if (BRIDGE_PROTOCOL_VERSION !== EXPECTED_PROTOCOL.protocolVersion || BRIDGE_PROTOCOL_EPOCH !== EXPECTED_PROTOCOL.epoch) throw new DriverFailure("PROTOCOL_MISMATCH");
    const caCertPath = resolvePathRef(this.#roots, parsePathRef(input.caCertRef));
    this.#bridgeUrl = bridgeUrl;
    this.#caCertPath = caCertPath;
    this.#vault = new TestOnlyPersistentVault(this.#vaultPath);
    this.#replica = new TestOnlyPersistentReplica(this.#replicaPath);
    this.#commands = new TestOnlyPersistentCommandReconciliation(this.#commandPath, this.#processInstanceId);
    this.#transport = new TestOnlyNodeWssFactory({ caCertPath, tlsServerName: "bridge.localhost", withheldAckPath: this.#ackPath });
    this.#core = this.#newCore(this.#transport, this.#vault, this.#replica);
    await this.#core.connect(bridgeUrl, this.#persisted.scope?.deploymentId);
    this.#state = "negotiated";
    return { state: "negotiated" };
  }

  async #pairingRequest(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["qrRef", "device"]);
    if (this.#persisted.revoked) throw new DriverFailure("AUTH_REJECTED");
    if (input.device !== "primary" || this.#core === null || this.#bridgeUrl === null || this.#pairing !== null) throw new DriverFailure("INVALID_STATE");
    const ref = parsePathRef(input.qrRef);
    if (ref.area !== "secrets") throw new DriverFailure("INVALID_PATH_REF");
    const file = exactObject(readJsonFile(resolvePathRef(this.#roots, ref)), ["v", "qrPayload"]);
    if (file.v !== 1 || typeof file.qrPayload !== "string") throw new DriverFailure("INVALID_REQUEST");
    const qr = parsePairingQrPayload(file.qrPayload);
    if (canonicalBridgeOrigin(qr.bridgeUrl) !== this.#bridgeUrl) throw new DriverFailure("INVALID_REQUEST");
    this.#pairing = this.#core.pair({
      lookup: {
        method: "qr",
        deploymentId: qr.deploymentId,
        instanceId: qr.instanceId,
        pairingSessionId: qr.pairingSessionId,
        pairingSecret: qr.pairingSecret,
      },
      deviceId: this.#persisted.deviceId,
      deviceName: "Wave D Mobile",
    });
    void this.#pairing.catch(() => undefined);
    return { state: "requested" };
  }

  async #pairingAwait(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["timeoutMs"]);
    if (this.#pairing === null) throw new DriverFailure("INVALID_STATE");
    const metadata = await within(this.#pairing, timeoutMs(input.timeoutMs));
    this.#pairing = null;
    this.#persisted = {
      ...this.#persisted,
      scope: this.#scopeFromMetadata(metadata),
      primaryWorkspaceId: null,
      primarySessionId: null,
      revoked: false,
    };
    this.#commitDriverState();
    this.#state = "paired";
    return { state: "paired", capabilityCount: metadata.grantedCapabilities.length };
  }

  async #authenticate(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["timeoutMs"]);
    if (this.#persisted.revoked) throw new DriverFailure("AUTH_REJECTED");
    const core = this.#requireCore();
    const scope = this.#requireScope();
    await within(core.authenticate(scope), timeoutMs(input.timeoutMs));
    this.#state = this.#persistentResyncRequired() ? "resync-required" : "authenticated";
    return { state: this.#state };
  }

  async #disconnect(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    exactObject(args, []);
    this.#requireTransport().disconnectCurrent();
    this.#subscriptionPrimary = false;
    this.#state = "disconnected";
    return { state: "disconnected" };
  }

  async #reconnect(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["timeoutMs"]);
    if (this.#persisted.revoked) throw new DriverFailure("AUTH_REJECTED");
    const scope = this.#requireScope();
    await within(this.#requireCore().connectAndAuthenticate(scope), timeoutMs(input.timeoutMs));
    this.#state = this.#persistentResyncRequired() ? "resync-required" : "authenticated";
    this.#subscriptionPrimary = false;
    return { state: this.#state };
  }

  async #driverState(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    exactObject(args, []);
    await this.#core?.settled();
    const vault = this.#vault;
    const replica = this.#replica;
    const scope = this.#persisted.scope;
    const replicaStatus = replica?.status(scope, this.#persisted.primarySessionId) ?? { eventCount: 0, resyncRequired: false };
    const counts = vault?.counts() ?? { bindings: 0, previousGenerations: 0 };
    const corePhase = this.#core?.state.phase;
    if (this.#persisted.revoked || corePhase === "revoked") this.#state = "revoked";
    else if (replicaStatus.resyncRequired || corePhase === "resync-required") this.#state = "resync-required";
    else if (this.#state !== "stopped" && this.#state !== "disconnected") {
      if (corePhase === "authenticated") this.#state = "authenticated";
      else if (corePhase === "credential-installed") this.#state = "paired";
      else if (corePhase === "connected") this.#state = "negotiated";
    }
    return {
      state: this.#state,
      replicaEventCount: replicaStatus.eventCount,
      credentialGenerationCount: counts.bindings + counts.previousGenerations,
      pendingRotationAck: existsSync(this.#ackPath),
    };
  }

  async #armFault(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["kind"]);
    if (input.kind === "withhold-next-rotation-ack") this.#requireTransport().armWithholdNextRotationAck();
    else if (input.kind === "corrupt-next-replica-cursor") this.#requireReplica().armCorruptNextCursor();
    else throw new DriverFailure("INVALID_REQUEST");
    return { armed: true, kind: input.kind };
  }

  async #stop(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    exactObject(args, []);
    this.#core?.close();
    this.#state = "stopped";
    this.#stopping = true;
    return { state: "stopped" };
  }

  async #command(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (typeof args.command !== "string") throw new DriverFailure("INVALID_REQUEST");
    // Only mobile.replica.replace may clear a sticky durable marker. The
    // general command surface cannot bypass that atomic recovery operation.
    if (this.#persistentResyncRequired()) throw new DriverFailure("RESYNC_REQUIRED");
    switch (args.command) {
      case "workspace.list-local": {
        exactObject(args, ["command"]);
        const result = await this.#sendCommand({ command: "workspace.list-local" });
        if (result.outcome !== "success") return this.#readOnlyError(result);
        if (result.result.command !== "workspace.list-local") throw new DriverFailure("INTERNAL_FAILURE");
        this.#persisted = { ...this.#persisted, primaryWorkspaceId: result.result.workspaces[0]?.workspaceId ?? null };
        this.#commitDriverState();
        return { outcome: "ok", workspaceCount: result.result.workspaces.length };
      }
      case "session.list": {
        const input = exactObject(args, ["command", "workspace"]);
        if (input.workspace !== null && input.workspace !== "primary") throw new DriverFailure("INVALID_REQUEST");
        const workspaceId = input.workspace === null ? null : this.#requireWorkspaceAlias();
        const result = await this.#sendCommand({ command: "session.list", workspaceId });
        if (result.outcome !== "success") return this.#readOnlyError(result);
        if (result.result.command !== "session.list") throw new DriverFailure("INTERNAL_FAILURE");
        this.#persisted = { ...this.#persisted, primarySessionId: result.result.sessions[0]?.sessionId ?? null };
        this.#commitDriverState();
        return { outcome: "ok", sessionCount: result.result.sessions.length };
      }
      case "session.snapshot": {
        const input = exactObject(args, ["command", "session"]);
        if (input.session !== "primary") throw new DriverFailure("INVALID_REQUEST");
        const result = await this.#sendCommand({ command: "session.snapshot", sessionId: this.#requireSessionAlias() });
        if (result.outcome !== "success") return this.#readOnlyError(result);
        if (result.result.command !== "session.snapshot") throw new DriverFailure("INTERNAL_FAILURE");
        return {
          outcome: "ok",
          eventCount: result.result.events.length,
          throughCursor: result.result.throughCursor,
          truncatedBefore: result.result.truncatedBefore,
        };
      }
      case "session.subscribe": {
        const input = exactObject(args, ["command", "session", "after"]);
        if (input.session !== "primary" || (input.after !== "replica" && input.after !== "stale" && input.after !== null)) throw new DriverFailure("INVALID_REQUEST");
        const sessionId = this.#requireSessionAlias();
        const status = this.#requireReplica().status(this.#requireScope(), sessionId);
        const afterCursor = input.after === null
          ? null
          : input.after === "replica"
            ? status.throughCursor
            : this.#staleCursor(status.throughCursor);
        const result = await this.#sendCommand({ command: "session.subscribe", sessionId, afterCursor });
        if (result.outcome === "error") {
          if (result.error.code === "RESYNC_REQUIRED") return { outcome: "resync-required", currentCursor: result.error.currentCursor };
          return this.#readOnlyError(result);
        }
        if (result.result.command !== "session.subscribe") throw new DriverFailure("INTERNAL_FAILURE");
        this.#subscriptionPrimary = true;
        return {
          outcome: "ok",
          replayCount: result.result.replay.length,
          throughCursor: result.result.throughCursor,
          subscription: "primary",
        };
      }
      case "session.send-message": {
        const input = exactObject(args, ["command", "session", "payloadRef", "reconcile"]);
        if (input.session !== "primary") throw new DriverFailure("INVALID_REQUEST");
        const ref = parsePathRef(input.payloadRef);
        if (ref.area !== "state") throw new DriverFailure("INVALID_PATH_REF");
        const payload = exactObject(readJsonFile(resolvePathRef(this.#roots, ref)), ["v", "text"]);
        if (payload.v !== 1 || typeof payload.text !== "string") throw new DriverFailure("INVALID_REQUEST");
        const mode = reconciliationMode(input.reconcile);
        const command: CommandPayload = { command: "session.send-message", sessionId: this.#requireSessionAlias(), text: payload.text };
        let result: CommandResultBody;
        if (mode === "fresh") {
          result = await this.#sendCommand(command);
        } else {
          let reconciled: ReconciledCommand;
          try {
            reconciled = mode === "begin"
              ? this.#requireCommands().begin(command, opaqueId(), opaqueId())
              : mode === "same"
                ? this.#requireCommands().same(command)
                : this.#requireCommands().conflict(command);
          } catch (error) {
            if (error instanceof CommandReconciliationError && error.code === "IDEMPOTENCY_CONFLICT") {
              return { outcome: "idempotency-conflict" };
            }
            throw error;
          }
          result = await this.#sendCommand(reconciled.input, {
            commandId: reconciled.commandId,
            idempotencyKey: reconciled.idempotencyKey,
          });
        }
        if (result.outcome === "error") return this.#mutatingError(result);
        if (result.result.command !== "session.send-message") throw new DriverFailure("INTERNAL_FAILURE");
        return { outcome: "ok", accepted: true, messageIdPresent: result.result.messageId.length > 0 };
      }
      case "session.cancel": {
        const input = exactObject(args, ["command", "session"]);
        if (input.session !== "primary") throw new DriverFailure("INVALID_REQUEST");
        const result = await this.#sendCommand({ command: "session.cancel", sessionId: this.#requireSessionAlias() });
        if (result.outcome === "error") return this.#mutatingError(result);
        if (result.result.command !== "session.cancel") throw new DriverFailure("INTERNAL_FAILURE");
        return { outcome: "ok", cancelled: result.result.cancelled };
      }
      default: throw new DriverFailure("INVALID_REQUEST");
    }
  }

  async #timelineAwait(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["subscription", "minimumCount", "timeoutMs"]);
    if (input.subscription !== "primary" || !this.#subscriptionPrimary) throw new DriverFailure("INVALID_STATE");
    const minimumCount = uint(input.minimumCount);
    const duration = timeoutMs(input.timeoutMs);
    const replica = this.#requireReplica();
    const scope = this.#requireScope();
    const sessionId = this.#requireSessionAlias();
    await waitUntil(async () => {
      await this.#requireCore().settled();
      return replica.status(scope, sessionId).eventCount >= minimumCount;
    }, duration);
    const status = replica.status(scope, sessionId);
    if (status.throughCursor === null) throw new DriverFailure("INVALID_STATE");
    return { eventCount: status.eventCount, throughCursor: status.throughCursor };
  }

  async #replaceReplica(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["session", "timeoutMs"]);
    if (input.session !== "primary") throw new DriverFailure("INVALID_REQUEST");
    const result = await within(this.#requireCore().sendCommand({ command: "session.snapshot", sessionId: this.#requireSessionAlias() }), timeoutMs(input.timeoutMs));
    if (result.outcome !== "success") throw new DriverFailure(result.error.code === "RESYNC_REQUIRED" ? "RESYNC_REQUIRED" : "UNAVAILABLE");
    if (result.result.command !== "session.snapshot") throw new DriverFailure("INTERNAL_FAILURE");
    this.#state = "authenticated";
    return {
      state: "replaced",
      eventCount: result.result.events.length,
      throughCursor: result.result.throughCursor,
      truncatedBefore: result.result.truncatedBefore,
    };
  }

  async #rotate(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["timeoutMs"]);
    await within(this.#requireCore().rotateToken(), timeoutMs(input.timeoutMs));
    return { state: existsSync(this.#ackPath) ? "ack-withheld" : "acknowledged" };
  }

  async #authProbe(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["generation", "timeoutMs"]);
    if (input.generation !== "current" && input.generation !== "previous") throw new DriverFailure("INVALID_REQUEST");
    const scope = this.#requireScope();
    const transport = new TestOnlyNodeWssFactory({
      caCertPath: this.#requireCaCertPath(),
      tlsServerName: "bridge.localhost",
      withheldAckPath: this.#ackPath,
    });
    const probeReplica = new TestOnlyPersistentReplica(join(this.#roots.state, "mobile-auth-probe-replica.json"));
    const probe = this.#newCore(transport, new GenerationVaultView(this.#requireVault(), input.generation), probeReplica);
    try {
      await within(probe.connectAndAuthenticate(scope), timeoutMs(input.timeoutMs));
      return { outcome: "authenticated" };
    } catch {
      return { outcome: "rejected" };
    } finally {
      probe.close();
    }
  }

  async #rotationAck(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["timeoutMs"]);
    timeoutMs(input.timeoutMs);
    assertPrivateFile(this.#ackPath);
    const phase = this.#requireCore().state.phase;
    if (phase !== "authenticated" && phase !== "resync-required") throw new DriverFailure("INVALID_STATE");
    this.#requireTransport().releaseWithheldAck();
    return { state: "acknowledged" };
  }

  async #revocationAwait(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const input = exactObject(args, ["timeoutMs"]);
    await waitUntil(async () => {
      await this.#requireCore().settled();
      return this.#requireCore().state.phase === "revoked";
    }, timeoutMs(input.timeoutMs));
    if (this.#requireVault().counts().bindings !== 0 || this.#requireReplica().status(this.#persisted.scope, this.#persisted.primarySessionId).eventCount !== 0) {
      throw new DriverFailure("INTERNAL_FAILURE");
    }
    removePrivateFile(this.#commandPath);
    removePrivateFile(this.#ackPath);
    this.#persisted = { ...this.#persisted, revoked: true };
    this.#commitDriverState();
    this.#state = "revoked";
    return { state: "revoked" };
  }

  #newCore(transport: TestOnlyNodeWssFactory, vault: CredentialVault, replica: TestOnlyPersistentReplica): BridgeClientCore {
    return new BridgeClientCore({
      transportFactory: transport,
      vault,
      replica,
      clientVersion: "1.0.0-wave-d-e2e",
      reconnectDelaysMs: [100, 250, 500, 1_000],
    });
  }

  async #sendCommand(payload: CommandPayload, options: { readonly commandId?: string; readonly idempotencyKey?: string } = {}): Promise<CommandResultBody> {
    return this.#requireCore().sendCommand(payload, options);
  }

  #readOnlyError(result: Extract<CommandResultBody, { outcome: "error" }>): never {
    if (result.error.code === "RESYNC_REQUIRED") throw new DriverFailure("RESYNC_REQUIRED");
    throw new DriverFailure(result.error.code === "UNAVAILABLE" ? "UNAVAILABLE" : "INTERNAL_FAILURE");
  }

  #mutatingError(result: Extract<CommandResultBody, { outcome: "error" }>): Record<string, unknown> {
    if (result.error.code === "DELIVERY_UNKNOWN") return { outcome: "delivery-unknown" };
    if (result.error.code === "UNAVAILABLE") return { outcome: "unavailable" };
    if (result.error.code === "IDEMPOTENCY_CONFLICT") return { outcome: "idempotency-conflict" };
    throw new DriverFailure(result.error.code === "RESYNC_REQUIRED" ? "RESYNC_REQUIRED" : "INTERNAL_FAILURE");
  }

  #scopeFromMetadata(metadata: BindingMetadata): BindingScope {
    return {
      origin: canonicalBridgeOrigin(metadata.origin),
      deploymentId: metadata.deploymentId,
      instanceId: metadata.instanceId,
      bindingId: metadata.bindingId,
      deviceId: metadata.deviceId,
    };
  }

  #staleCursor(cursor: string | null): string {
    if (cursor === null) return "0";
    const parsed = BigInt(cursor);
    return parsed > 0n ? (parsed - 1n).toString() : "0";
  }

  #persistentResyncRequired(): boolean {
    if (this.#replica === null || this.#persisted.scope === null || this.#persisted.primarySessionId === null) return false;
    return this.#replica.status(this.#persisted.scope, this.#persisted.primarySessionId).resyncRequired;
  }

  #loadDriverState(): PersistedDriverState {
    if (!existsSync(this.#driverStatePath)) {
      const state: PersistedDriverState = {
        version: 1,
        deviceId: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url"),
        scope: null,
        primaryWorkspaceId: null,
        primarySessionId: null,
        revoked: false,
      };
      atomicWritePrivateJson(this.#driverStatePath, state);
      return state;
    }
    return parsePersistedState(readJsonFile(this.#driverStatePath));
  }

  #commitDriverState(): void {
    atomicWritePrivateJson(this.#driverStatePath, this.#persisted);
  }

  #requireCore(): BridgeClientCore {
    if (this.#core === null) throw new DriverFailure("NOT_READY");
    return this.#core;
  }
  #requireTransport(): TestOnlyNodeWssFactory {
    if (this.#transport === null) throw new DriverFailure("NOT_READY");
    return this.#transport;
  }
  #requireVault(): TestOnlyPersistentVault {
    if (this.#vault === null) throw new DriverFailure("NOT_READY");
    return this.#vault;
  }
  #requireReplica(): TestOnlyPersistentReplica {
    if (this.#replica === null) throw new DriverFailure("NOT_READY");
    return this.#replica;
  }
  #requireCommands(): TestOnlyPersistentCommandReconciliation {
    if (this.#commands === null) throw new DriverFailure("NOT_READY");
    return this.#commands;
  }
  #requireScope(): BindingScope {
    const scope = this.#persisted.scope;
    if (scope === null) throw new DriverFailure("INVALID_STATE");
    return scope;
  }
  #requireWorkspaceAlias(): string {
    if (this.#persisted.primaryWorkspaceId === null) throw new DriverFailure("ALIAS_UNAVAILABLE");
    return this.#persisted.primaryWorkspaceId;
  }
  #requireSessionAlias(): string {
    if (this.#persisted.primarySessionId === null) throw new DriverFailure("ALIAS_UNAVAILABLE");
    return this.#persisted.primarySessionId;
  }
  #requireCaCertPath(): string {
    if (this.#caCertPath === null) throw new DriverFailure("NOT_READY");
    return this.#caCertPath;
  }
}

function controlRootFromArgv(argv: readonly string[]): string {
  if (argv.length !== 2 || argv[0] !== "--control-root" || argv[1] === undefined) throw new DriverFailure("INVALID_REQUEST");
  return argv[1];
}

function writeResponse(response: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(response)}\n`);
}

async function main(): Promise<void> {
  // Bun 1.3.14 shadows the bare `ws` package and its HTTP compatibility layer
  // does not honor Node ws custom-CA ClientOptions. Preserve the coordinator's
  // direct Bun launch shape, but hand the unopened control stream to Node with
  // the repository-pinned tsx loader before constructing any transport.
  if (typeof globalThis.Bun !== "undefined") {
    const script = fileURLToPath(import.meta.url);
    const clientCore = fileURLToPath(new URL("../packages/client-core/", import.meta.url));
    const child = spawnSync("node", ["--import", "tsx", script, ...process.argv.slice(2)], {
      cwd: clientCore,
      stdio: "inherit",
    });
    process.exitCode = child.status ?? 2;
    return;
  }

  let driver: MobileE2eDriver;
  try {
    driver = new MobileE2eDriver(controlRootFromArgv(process.argv.slice(2)));
  } catch {
    process.exitCode = 2;
    return;
  }
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
  for await (const line of lines) {
    let id = "invalid";
    try {
      if (Buffer.byteLength(line, "utf8") > MAX_CONTROL_LINE_BYTES) throw new DriverFailure("INVALID_REQUEST");
      const parsed = JSON.parse(line) as unknown;
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) && typeof (parsed as Record<string, unknown>).id === "string") {
        try { id = safeString((parsed as Record<string, unknown>).id, 128); } catch { id = "invalid"; }
      }
      const request = parseEnvelope(parsed);
      id = request.id;
      const result = await driver.dispatch(request);
      writeResponse({ v: 1, id, ok: true, result });
    } catch (error) {
      writeResponse({ v: 1, id, ok: false, error: { code: errorCode(error) } });
    }
    if (driver.stopping) break;
  }
}

void main();
