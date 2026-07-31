import {
  BRIDGE_ENDPOINTS,
  BRIDGE_PROTOCOL_VERSION,
  CLOSE_CODES,
  COMMAND_CAPABILITIES,
  encodeBase64Url,
  parseMobileServerMessage,
  serializeBridgeMessage,
  type CommandCapability,
  type CommandPayload,
  type CommandResultBody,
  type MobileClientMessage,
  type MobileServerMessage,
  type TimelineEvent,
} from "@mkrate/bridge-protocol";
import { type ClientLogger, type FrameType, type OperationName, type ResyncReason, silentLogger } from "./logger.js";
import {
  canonicalBridgeOrigin,
  hasCapability,
  sameScope,
  type AuthenticatedTuple,
  type BindingMetadata,
  type BindingScope,
} from "./model.js";
import { initialClientState, reduceClientState, type ClientState } from "./state-machine.js";
import type { CredentialVault, ReplicaAppendResult, ReplicaStore } from "./storage.js";

export interface BridgeTransportConnection {
  send(frame: string): void;
  close(code: number, reason: string): void;
}

export interface BridgeTransportObserver {
  readonly connectionEpoch: number;
  onFrame(frame: string): void;
  onClose(code: number): void;
}

/** TLS policy and WebSocket implementation belong to the platform adapter. */
export interface BridgeTransportFactory {
  open(origin: string, endpoint: string, observer: BridgeTransportObserver): Promise<BridgeTransportConnection>;
}

export interface Scheduler {
  now(): number;
  set(delayMs: number, callback: () => void): unknown;
  clear(handle: unknown): void;
}

export const systemScheduler: Scheduler = {
  now: () => Date.now(),
  set: (delayMs, callback) => setTimeout(callback, delayMs),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface IdSource {
  next(): string;
}

export const randomIdSource: IdSource = {
  next(): string {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return encodeBase64Url(bytes);
  },
};

export interface BridgeClientCoreOptions {
  readonly transportFactory: BridgeTransportFactory;
  readonly vault: CredentialVault;
  readonly replica: ReplicaStore;
  readonly scheduler?: Scheduler;
  readonly ids?: IdSource;
  readonly logger?: ClientLogger;
  readonly clientVersion?: string;
  readonly operationDeadlineMs?: number;
  readonly connectDeadlineMs?: number;
  readonly reconnectDelaysMs?: readonly number[];
}

export interface PairOptions {
  readonly lookup: Extract<MobileClientMessage, { type: "pairing.request" }>["lookup"];
  readonly deviceId: string;
  readonly deviceName: string;
  readonly requestedCapabilities?: readonly CommandCapability[];
}

export interface CommandOptions {
  readonly commandId?: string;
  readonly idempotencyKey?: string;
}

export class ClientCoreError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ClientCoreError";
    this.code = code;
  }
}

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason: unknown) => void;
}

interface Operation<T, Expected> extends Deferred<T> {
  readonly name: OperationName;
  readonly operationEpoch: number;
  readonly connectionEpoch: number;
  readonly requestId: string;
  expected: Expected;
  readonly deadline: unknown;
}

type AnyOperation = Operation<any, any>;

interface PairExpected {
  readonly deploymentId: string;
  readonly instanceId: string;
  readonly pairingRequestId: string;
  readonly deviceId: string;
  readonly origin: string;
}

interface AuthExpected {
  readonly scope: BindingScope;
  readonly vaultRevision: string;
}

interface CommandExpected {
  readonly tuple: AuthenticatedTuple;
  readonly payload: CommandPayload;
  readonly commandId: string;
  readonly idempotencyKey: string;
}

interface SubscriptionRoute {
  readonly scope: BindingScope;
  readonly connectionEpoch: number;
  readonly subscriptionId: string;
  readonly sessionId: string;
  readonly throughCursor: string;
}

type Accepted = Extract<MobileServerMessage, { type: "deployment.accepted" }>;
type Paired = BindingMetadata;
type Authenticated = Extract<MobileServerMessage, { type: "mobile.authenticated" }>;
type Rotated = Extract<MobileServerMessage, { type: "mobile.token.rotated" }>;
type Revoked = Extract<MobileServerMessage, { type: "mobile.revoked" }>;
type CommandResult = Extract<MobileServerMessage, { type: "command.result" }>;

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

function commandName(result: CommandResultBody): CommandPayload["command"] {
  return result.outcome === "success" ? result.result.command : result.command;
}

function sessionForPayload(payload: CommandPayload): string | null {
  return "sessionId" in payload ? payload.sessionId : null;
}

function tupleFieldsMatch(scope: BindingScope, message: { deploymentId: string; instanceId: string; bindingId: string }): boolean {
  return scope.deploymentId === message.deploymentId && scope.instanceId === message.instanceId && scope.bindingId === message.bindingId;
}

function classifyAppend(result: ReplicaAppendResult): ResyncReason | null {
  return result.kind === "conflict" ? result.reason : null;
}

function operationScope(operation: AnyOperation | undefined): BindingScope | null {
  if (operation === undefined || typeof operation.expected !== "object" || operation.expected === null) return null;
  if ("scope" in operation.expected) return operation.expected.scope as BindingScope;
  if ("tuple" in operation.expected && typeof operation.expected.tuple === "object" && operation.expected.tuple !== null && "scope" in operation.expected.tuple) {
    return operation.expected.tuple.scope as BindingScope;
  }
  return null;
}

function cursorSequenceMatches(events: readonly TimelineEvent[], afterCursor: string | null, throughCursor: string): boolean {
  const seen = new Set<string>();
  let cursor = afterCursor === null ? null : BigInt(afterCursor);
  for (const event of events) {
    if (seen.has(event.eventId)) return false;
    seen.add(event.eventId);
    const next = BigInt(event.cursor);
    if (cursor !== null && next !== cursor + 1n) return false;
    cursor = next;
  }
  if (events.length === 0) return afterCursor === null || throughCursor === afterCursor;
  return cursor?.toString() === throughCursor;
}

export class BridgeClientCore {
  readonly #factory: BridgeTransportFactory;
  readonly #vault: CredentialVault;
  readonly #replica: ReplicaStore;
  readonly #scheduler: Scheduler;
  readonly #ids: IdSource;
  readonly #logger: ClientLogger;
  readonly #clientVersion: string;
  readonly #operationDeadlineMs: number;
  readonly #connectDeadlineMs: number;
  readonly #reconnectDelaysMs: readonly number[];
  #state: ClientState = initialClientState;
  #origin: string | null = null;
  #connection: BridgeTransportConnection | null = null;
  #connectionEpoch = 0;
  #operationEpoch = 0;
  #usedIds = new Set<string>();
  #singletons = new Map<OperationName, AnyOperation>();
  #commands = new Map<string, Operation<CommandResultBody, CommandExpected>>();
  #subscriptions = new Map<string, SubscriptionRoute>();
  #resyncSessions = new Set<string>();
  #activeMetadata: BindingMetadata | null = null;
  #reconnectHandle: unknown | null = null;
  #reconnectAttempt = 0;
  #inbound: Promise<void> = Promise.resolve();

  constructor(options: BridgeClientCoreOptions) {
    this.#factory = options.transportFactory;
    this.#vault = options.vault;
    this.#replica = options.replica;
    this.#scheduler = options.scheduler ?? systemScheduler;
    this.#ids = options.ids ?? randomIdSource;
    this.#logger = options.logger ?? silentLogger;
    this.#clientVersion = options.clientVersion ?? "0.0.0-client-core";
    this.#operationDeadlineMs = options.operationDeadlineMs ?? 30_000;
    this.#connectDeadlineMs = options.connectDeadlineMs ?? 15_000;
    this.#reconnectDelaysMs = options.reconnectDelaysMs ?? [250, 1_000, 3_000, 10_000];
    if (this.#operationDeadlineMs <= 0 || this.#connectDeadlineMs <= 0 || this.#reconnectDelaysMs.some((delay) => delay < 0)) {
      throw new Error("Deadlines and reconnect delays must be finite and non-negative");
    }
  }

  get state(): ClientState {
    return this.#state;
  }

  async connect(origin: string, expectedDeploymentId?: string): Promise<Accepted> {
    this.#assertNoCredentialMutation("connect");
    const canonicalOrigin = canonicalBridgeOrigin(origin);
    this.#cancelReconnect();
    const connectionEpoch = ++this.#connectionEpoch;
    this.#invalidateConnection("superseded");
    this.#state = reduceClientState(this.#state, { type: "connect", connectionEpoch });
    this.#origin = canonicalOrigin;

    let opened: BridgeTransportConnection;
    try {
      opened = await this.#openTransportWithDeadline(
        this.#factory.open(canonicalOrigin, BRIDGE_ENDPOINTS.mobile, {
          connectionEpoch,
          onFrame: (frame) => this.#queueFrame(connectionEpoch, frame),
          onClose: (code) => this.#queueClose(connectionEpoch, code),
        }),
      );
    } catch (error) {
      if (connectionEpoch === this.#connectionEpoch && this.#state.phase === "connecting") {
        this.#state = reduceClientState(this.#state, { type: "connection-failed", reason: "open-failed" });
      }
      throw error;
    }
    if (connectionEpoch !== this.#connectionEpoch || this.#state.phase === "closed") {
      opened.close(1000, "superseded");
      throw new ClientCoreError("SUPERSEDED", "Connection open completed for a stale epoch");
    }
    this.#connection = opened;
    this.#state = reduceClientState(this.#state, { type: "socket-open", connectionEpoch });
    this.#logger.write("info", { event: "connection.opened", connectionEpoch });

    const requestId = this.#nextUniqueId();
    const operation = this.#startSingleton<Accepted, { readonly expectedDeploymentId?: string }>(
      "negotiate",
      requestId,
      expectedDeploymentId === undefined ? {} : { expectedDeploymentId },
    );
    try {
      this.#send({
        type: "deployment.negotiate",
        endpoint: "mobile",
        supportedVersions: [BRIDGE_PROTOCOL_VERSION],
        clientVersion: this.#clientVersion,
        requestId,
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch (error) {
      this.#finishSingleton("negotiate", operation, "rejected");
      this.#state = reduceClientState(this.#state, { type: "negotiate-failed", reason: "send-failed" });
      operation.reject(error);
    }
    return operation.promise;
  }

  async pair(options: PairOptions): Promise<BindingMetadata> {
    this.#requirePhase("connected");
    if (this.#origin === null || this.#state.deploymentId === null) throw new ClientCoreError("NOT_NEGOTIATED", "Deployment is not negotiated");
    if (options.lookup.deploymentId !== this.#state.deploymentId) throw new ClientCoreError("TUPLE_MISMATCH", "Pairing deployment does not match negotiated deployment");
    const requestId = this.#nextUniqueId();
    const pairingRequestId = this.#nextUniqueId();
    const expected: PairExpected = {
      deploymentId: options.lookup.deploymentId,
      instanceId: options.lookup.instanceId,
      pairingRequestId,
      deviceId: options.deviceId,
      origin: this.#origin,
    };
    const operation = this.#startSingleton<Paired, PairExpected>("pair", requestId, expected);
    this.#state = reduceClientState(this.#state, { type: "pair-start", connectionEpoch: this.#connectionEpoch });
    try {
      this.#send({
        type: "pairing.request",
        pairingRequestId,
        lookup: options.lookup,
        deviceId: options.deviceId,
        deviceName: options.deviceName,
        requestedCapabilities: [...(options.requestedCapabilities ?? COMMAND_CAPABILITIES)],
        requestId,
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch (error) {
      this.#finishSingleton("pair", operation, "rejected");
      this.#state = reduceClientState(this.#state, { type: "pair-failed", reason: "send-failed" });
      operation.reject(error);
    }
    return operation.promise;
  }

  authenticate(scope: BindingScope): Promise<Authenticated> {
    this.#requirePhase("connected", "credential-installed");
    const exactScope = Object.freeze({ ...scope, origin: canonicalBridgeOrigin(scope.origin) });
    this.#assertNegotiatedScope(exactScope);
    const requestId = this.#nextUniqueId();
    const operation = this.#beginOperation<Authenticated, AuthExpected>("authenticate", requestId, {
      scope: exactScope,
      vaultRevision: "pending-read",
    });
    this.#singletons.set("authenticate", operation);
    void this.#continueAuthentication(operation, exactScope);
    return operation.promise;
  }

  async #continueAuthentication(operation: Operation<Authenticated, AuthExpected>, exactScope: BindingScope): Promise<void> {
    try {
      const metadata = await this.#vault.readMetadata(exactScope);
      if (!this.#isCurrentSingleton("authenticate", operation)) return;
      if (metadata === null || !sameScope(metadata, exactScope)) {
        this.#finishSingleton("authenticate", operation, "rejected");
        operation.reject(new ClientCoreError("CREDENTIAL_MISSING", "No credential exists for the exact binding tuple"));
        return;
      }
      if (metadata.tokenExpiresAtMs <= this.#scheduler.now()) {
        this.#finishSingleton("authenticate", operation, "rejected");
        this.#state = reduceClientState(this.#state, { type: "token-expired", reason: "local-expiry" });
        operation.reject(new ClientCoreError("TOKEN_EXPIRED", "Binding credential is expired"));
        return;
      }

      const activeMetadata = Object.freeze({
        ...metadata,
        origin: exactScope.origin,
        grantedCapabilities: Object.freeze([...metadata.grantedCapabilities]),
      });
      operation.expected = { scope: exactScope, vaultRevision: activeMetadata.vaultRevision };
      this.#activeMetadata = activeMetadata;
      this.#state = reduceClientState(this.#state, { type: "auth-start", connectionEpoch: this.#connectionEpoch, scope: exactScope });
      await this.#vault.withCredential(exactScope, activeMetadata.vaultRevision, async (bindingToken) => {
        if (!this.#isCurrentSingleton("authenticate", operation)) return;
        this.#send({
          type: "mobile.auth",
          deploymentId: exactScope.deploymentId,
          instanceId: exactScope.instanceId,
          bindingId: exactScope.bindingId,
          bindingToken,
          requestId: operation.requestId,
          version: BRIDGE_PROTOCOL_VERSION,
        });
      });
    } catch (error) {
      if (!this.#isCurrentSingleton("authenticate", operation)) return;
      this.#finishSingleton("authenticate", operation, "rejected");
      if (this.#state.phase === "authenticating") {
        this.#state = reduceClientState(this.#state, { type: "auth-failed", reason: "vault-or-send-failed" });
      }
      operation.reject(error);
    }
  }

  async connectAndAuthenticate(scope: BindingScope): Promise<Authenticated> {
    await this.connect(scope.origin, scope.deploymentId);
    return this.authenticate(scope);
  }

  rotateToken(options: CommandOptions = {}): Promise<Rotated> {
    this.#assertNoCredentialMutation("rotate");
    const tuple = this.#requireAuthenticated();
    const metadata = this.#requireActiveMetadata(tuple.scope);
    const requestId = this.#nextUniqueId();
    const idempotencyKey = this.#claimId(options.idempotencyKey ?? this.#ids.next());
    const operation = this.#startSingleton<Rotated, { readonly tuple: AuthenticatedTuple; readonly metadata: BindingMetadata }>(
      "rotate",
      requestId,
      { tuple, metadata },
    );
    void this.#sendRotation(operation, idempotencyKey);
    return operation.promise;
  }

  async #sendRotation(
    operation: Operation<Rotated, { readonly tuple: AuthenticatedTuple; readonly metadata: BindingMetadata }>,
    idempotencyKey: string,
  ): Promise<void> {
    const { tuple, metadata } = operation.expected;
    try {
      await this.#vault.withCredential(tuple.scope, metadata.vaultRevision, async (currentToken) => {
        if (!this.#isCurrentSingleton("rotate", operation)) return;
        this.#send({
          type: "mobile.token.rotate",
          deploymentId: tuple.scope.deploymentId,
          instanceId: tuple.scope.instanceId,
          bindingId: tuple.scope.bindingId,
          idempotencyKey,
          currentToken,
          requestId: operation.requestId,
          version: BRIDGE_PROTOCOL_VERSION,
        });
      });
    } catch (error) {
      if (!this.#isCurrentSingleton("rotate", operation)) return;
      this.#finishSingleton("rotate", operation, "rejected");
      this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: "rotate-send-unknown" });
      operation.reject(error);
    }
  }

  revoke(options: CommandOptions = {}): Promise<Revoked> {
    this.#assertNoCredentialMutation("revoke");
    const tuple = this.#requireAuthenticated();
    const metadata = this.#requireActiveMetadata(tuple.scope);
    const requestId = this.#nextUniqueId();
    const idempotencyKey = this.#claimId(options.idempotencyKey ?? this.#ids.next());
    const operation = this.#startSingleton<Revoked, { readonly tuple: AuthenticatedTuple; readonly metadata: BindingMetadata }>(
      "revoke",
      requestId,
      { tuple, metadata },
    );
    try {
      this.#send({
        type: "mobile.revoke",
        deploymentId: tuple.scope.deploymentId,
        instanceId: tuple.scope.instanceId,
        bindingId: tuple.scope.bindingId,
        idempotencyKey,
        requestId,
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch (error) {
      this.#finishSingleton("revoke", operation, "rejected");
      this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: "revoke-send-unknown" });
      operation.reject(error);
    }
    return operation.promise;
  }

  sendCommand(payload: CommandPayload, options: CommandOptions = {}): Promise<CommandResultBody> {
    const tuple = this.#requireAuthenticatedForCommand(payload);
    if (!hasCapability(tuple, payload.command)) throw new ClientCoreError("CAPABILITY_DENIED", `Capability ${payload.command} is not granted`);
    const commandId = this.#claimId(options.commandId ?? this.#ids.next());
    const idempotencyKey = this.#claimId(options.idempotencyKey ?? this.#ids.next());
    if (this.#commands.has(commandId)) throw new ClientCoreError("DUPLICATE_ID", "Command ID is already in flight");
    const operation = this.#beginOperation<CommandResultBody, CommandExpected>("command", commandId, {
      tuple,
      payload,
      commandId,
      idempotencyKey,
    });
    this.#commands.set(commandId, operation);
    try {
      this.#send({
        type: "command.request",
        bindingId: tuple.scope.bindingId,
        commandId,
        idempotencyKey,
        sentAtMs: this.#scheduler.now(),
        payload,
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch {
      this.#commands.delete(commandId);
      this.#scheduler.clear(operation.deadline);
      const mutating = payload.command === "session.send-message" || payload.command === "session.cancel";
      operation.resolve({
        bindingId: tuple.scope.bindingId,
        commandId,
        outcome: "error",
        completedAtMs: this.#scheduler.now(),
        command: payload.command,
        error: mutating ? { code: "DELIVERY_UNKNOWN", retryable: false, retryAfterMs: null } : { code: "UNAVAILABLE", retryable: true, retryAfterMs: null },
      });
    }
    return operation.promise;
  }

  close(): void {
    if (this.#state.phase === "closed") return;
    this.#cancelReconnect();
    const connection = this.#connection;
    const credentialMutationInFlight = this.#singletons.has("rotate") || this.#singletons.has("revoke");
    this.#connection = null;
    this.#invalidateConnection("superseded");
    const reason = credentialMutationInFlight ? "credential-mutation-interrupted" : "client-close";
    this.#state = reduceClientState(this.#state, { type: "close", reason });
    connection?.close(1000, reason);
  }

  /** Test/E2E-safe observation point: drains serialized inbound persistence work. */
  async settled(): Promise<void> {
    await this.#inbound;
  }

  #queueFrame(connectionEpoch: number, frame: string): void {
    this.#inbound = this.#inbound.then(async () => {
      if (connectionEpoch !== this.#connectionEpoch || this.#state.phase === "closed") return;
      let message: MobileServerMessage;
      try {
        message = parseMobileServerMessage(frame);
      } catch {
        this.#logger.write("warn", { event: "frame.rejected", frameType: "unknown", reason: "parse", connectionEpoch });
        return;
      }
      await this.#handleMessage(connectionEpoch, message);
    }).catch(() => {
      this.#logger.write("error", { event: "frame.rejected", frameType: "internal", reason: "state", connectionEpoch });
    });
  }

  #queueClose(connectionEpoch: number, code: number): void {
    this.#inbound = this.#inbound.then(() => this.#handleClose(connectionEpoch, code));
  }

  async #handleMessage(connectionEpoch: number, message: MobileServerMessage): Promise<void> {
    if (connectionEpoch !== this.#connectionEpoch) return;
    switch (message.type) {
      case "deployment.accepted":
        this.#handleNegotiated(message);
        return;
      case "pairing.approved":
        await this.#handlePairApproved(message);
        return;
      case "pairing.rejected":
        this.#handlePairRejected(message);
        return;
      case "mobile.authenticated":
        this.#handleAuthenticated(message);
        return;
      case "mobile.token.rotated":
        await this.#handleRotated(message);
        return;
      case "mobile.revoked":
        await this.#handleRevoked(message);
        return;
      case "command.result":
        await this.#handleCommandResult(message);
        return;
      case "timeline.event":
        await this.#handleTimeline(message);
        return;
      case "session.subscription.closed":
        await this.#handleSubscriptionClosed(message);
        return;
      case "presence.changed":
        if (message.subject === "mobile" && message.state === "revoked") await this.#handlePresenceRevoked(message);
        return;
      case "bridge.error":
        await this.#handleBridgeError(message);
        return;
    }
  }

  #handleNegotiated(message: Accepted): void {
    const operation = this.#getSingleton<Accepted, { readonly expectedDeploymentId?: string }>("negotiate");
    if (operation === null || operation.requestId !== message.requestId || message.endpoint !== "mobile") return this.#rejectFrame(message.type, "uncorrelated");
    if (operation.expected.expectedDeploymentId !== undefined && operation.expected.expectedDeploymentId !== message.deploymentId) {
      this.#finishSingleton("negotiate", operation, "rejected");
      this.#state = reduceClientState(this.#state, { type: "deployment-mismatch", reason: "expected-deployment" });
      operation.reject(new ClientCoreError("DEPLOYMENT_MISMATCH", "Negotiated deployment does not match binding"));
      return;
    }
    this.#state = reduceClientState(this.#state, { type: "negotiated", connectionEpoch: operation.connectionEpoch, deploymentId: message.deploymentId });
    this.#finishSingleton("negotiate", operation, "success");
    operation.resolve(message);
  }

  async #handlePairApproved(message: Extract<MobileServerMessage, { type: "pairing.approved" }>): Promise<void> {
    const operation = this.#getSingleton<Paired, PairExpected>("pair");
    if (operation === null || operation.requestId !== message.requestId || operation.expected.pairingRequestId !== message.pairingRequestId) return this.#rejectFrame(message.type, "uncorrelated");
    if (operation.expected.deploymentId !== message.deploymentId || operation.expected.instanceId !== message.instanceId || this.#state.deploymentId !== message.deploymentId) {
      return this.#rejectFrame(message.type, "tuple");
    }
    const scope: BindingScope = {
      origin: operation.expected.origin,
      deploymentId: message.deploymentId,
      instanceId: message.instanceId,
      bindingId: message.bindingId,
      deviceId: operation.expected.deviceId,
    };
    try {
      const metadata = await this.#vault.install(scope, {
        bindingToken: message.bindingToken,
        tokenExpiresAtMs: message.tokenExpiresAtMs,
        grantedCapabilities: message.grantedCapabilities,
      }, null);
      if (!this.#isCurrentSingleton("pair", operation)) {
        this.#logger.write("warn", { event: "credential.mutation", operation: "install", outcome: "superseded" });
        return;
      }
      if (!sameScope(metadata, scope)) throw new ClientCoreError("VAULT_TUPLE_MISMATCH", "Vault committed metadata for a different tuple");
      const committed = Object.freeze({ ...metadata, origin: canonicalBridgeOrigin(metadata.origin), grantedCapabilities: Object.freeze([...metadata.grantedCapabilities]) });
      this.#activeMetadata = committed;
      this.#state = reduceClientState(this.#state, { type: "credential-installed", connectionEpoch: operation.connectionEpoch, scope });
      this.#logger.write("info", { event: "credential.mutation", operation: "install", outcome: "committed" });
      this.#finishSingleton("pair", operation, "success");
      operation.resolve(committed);
    } catch (error) {
      if (!this.#isCurrentSingleton("pair", operation)) return;
      this.#logger.write("error", { event: "credential.mutation", operation: "install", outcome: "failed" });
      this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: "pair-install-failed" });
      this.#finishSingleton("pair", operation, "rejected");
      operation.reject(error);
    }
  }

  #handlePairRejected(message: Extract<MobileServerMessage, { type: "pairing.rejected" }>): void {
    const operation = this.#getSingleton<Paired, PairExpected>("pair");
    if (operation === null || operation.requestId !== message.requestId || operation.expected.pairingRequestId !== message.pairingRequestId) return this.#rejectFrame(message.type, "uncorrelated");
    this.#finishSingleton("pair", operation, "rejected");
    this.#state = reduceClientState(this.#state, { type: "pair-failed", reason: message.reason });
    operation.reject(new ClientCoreError(message.reason, "Pairing was rejected"));
  }

  #handleAuthenticated(message: Authenticated): void {
    const operation = this.#getSingleton<Authenticated, AuthExpected>("authenticate");
    if (operation === null || operation.requestId !== message.requestId) return this.#rejectFrame(message.type, "uncorrelated");
    if (!tupleFieldsMatch(operation.expected.scope, message) || this.#state.deploymentId !== message.deploymentId) return this.#rejectFrame(message.type, "tuple");
    const tuple: AuthenticatedTuple = {
      scope: operation.expected.scope,
      connectionId: message.connectionId,
      connectionEpoch: operation.connectionEpoch,
      grantedCapabilities: message.grantedCapabilities,
    };
    if (this.#activeMetadata !== null) {
      this.#activeMetadata = Object.freeze({
        ...this.#activeMetadata,
        tokenExpiresAtMs: message.tokenExpiresAtMs,
        grantedCapabilities: Object.freeze([...message.grantedCapabilities]),
      });
    }
    this.#state = reduceClientState(this.#state, { type: "authenticated", connectionEpoch: operation.connectionEpoch, tuple });
    if (this.#resyncSessions.size > 0) {
      this.#state = reduceClientState(this.#state, { type: "resync-required", reason: "reconnect-requires-snapshot" });
    }
    this.#reconnectAttempt = 0;
    this.#finishSingleton("authenticate", operation, "success");
    operation.resolve(message);
  }

  async #handleRotated(message: Rotated): Promise<void> {
    const operation = this.#getSingleton<Rotated, { readonly tuple: AuthenticatedTuple; readonly metadata: BindingMetadata }>("rotate");
    if (operation === null || operation.requestId !== message.requestId) return this.#rejectFrame(message.type, "uncorrelated");
    if (!tupleFieldsMatch(operation.expected.tuple.scope, message) || operation.expected.tuple.connectionEpoch !== this.#connectionEpoch) return this.#rejectFrame(message.type, "tuple");
    try {
      const metadata = await this.#vault.install(operation.expected.tuple.scope, {
        bindingToken: message.bindingToken,
        tokenExpiresAtMs: message.tokenExpiresAtMs,
        grantedCapabilities: operation.expected.tuple.grantedCapabilities,
      }, operation.expected.metadata.vaultRevision);
      if (!this.#isCurrentSingleton("rotate", operation)) {
        this.#logger.write("warn", { event: "credential.mutation", operation: "rotate", outcome: "superseded" });
        return;
      }
      if (!sameScope(metadata, operation.expected.tuple.scope)) throw new ClientCoreError("VAULT_TUPLE_MISMATCH", "Vault committed rotated metadata for another tuple");
      const committed = Object.freeze({ ...metadata, origin: canonicalBridgeOrigin(metadata.origin), grantedCapabilities: Object.freeze([...metadata.grantedCapabilities]) });
      this.#activeMetadata = committed;
      this.#logger.write("info", { event: "credential.mutation", operation: "rotate", outcome: "committed" });
      this.#send({
        type: "mobile.token.rotate-ack",
        deploymentId: committed.deploymentId,
        instanceId: committed.instanceId,
        bindingId: committed.bindingId,
        rotationRequestId: message.requestId,
        requestId: this.#nextUniqueId(),
        version: BRIDGE_PROTOCOL_VERSION,
      });
      this.#finishSingleton("rotate", operation, "success");
      operation.resolve(message);
    } catch (error) {
      if (!this.#isCurrentSingleton("rotate", operation)) return;
      this.#logger.write("error", { event: "credential.mutation", operation: "rotate", outcome: "failed" });
      this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: "rotation-install-failed" });
      this.#finishSingleton("rotate", operation, "rejected");
      operation.reject(error);
    }
  }

  async #handleRevoked(message: Revoked): Promise<void> {
    const operation = this.#getSingleton<Revoked, { readonly tuple: AuthenticatedTuple; readonly metadata: BindingMetadata }>("revoke");
    if (operation === null || operation.requestId !== message.requestId) return this.#rejectFrame(message.type, "uncorrelated");
    if (!tupleFieldsMatch(operation.expected.tuple.scope, message) || operation.expected.tuple.connectionEpoch !== this.#connectionEpoch) return this.#rejectFrame(message.type, "tuple");
    this.#settleCommandsForCredentialTerminal();
    try {
      await Promise.all([
        this.#vault.delete(operation.expected.tuple.scope, operation.expected.metadata.vaultRevision),
        this.#replica.clearBinding(operation.expected.tuple.scope),
      ]);
      if (!this.#isCurrentSingleton("revoke", operation)) {
        this.#logger.write("warn", { event: "credential.mutation", operation: "delete", outcome: "superseded" });
        return;
      }
      this.#activeMetadata = null;
      this.#subscriptions.clear();
      this.#resyncSessions.clear();
      this.#state = reduceClientState(this.#state, { type: "revoked", reason: "local-and-remote-revoked" });
      this.#logger.write("info", { event: "credential.mutation", operation: "delete", outcome: "committed" });
      this.#finishSingleton("revoke", operation, "success");
      operation.resolve(message);
    } catch (error) {
      if (!this.#isCurrentSingleton("revoke", operation)) return;
      this.#logger.write("error", { event: "credential.mutation", operation: "delete", outcome: "failed" });
      this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: "revocation-cleanup-failed" });
      this.#finishSingleton("revoke", operation, "rejected");
      operation.reject(error);
    }
  }

  async #handleCommandResult(message: CommandResult): Promise<void> {
    const operation = this.#commands.get(message.commandId);
    if (operation === undefined) return this.#rejectFrame(message.type, "uncorrelated");
    const expected = operation.expected;
    if (operation.connectionEpoch !== this.#connectionEpoch || expected.tuple.scope.bindingId !== message.bindingId || commandName(message) !== expected.payload.command) {
      return this.#rejectFrame(message.type, "tuple");
    }
    if (message.outcome === "success" && !this.#resultMatchesPayload(expected.payload, message.result)) return this.#rejectFrame(message.type, "route");

    if (message.outcome === "success" && message.result.command === "session.snapshot") {
      if (!cursorSequenceMatches(message.result.events, null, message.result.throughCursor)) {
        await this.#enterResync(expected.tuple.scope, message.result.session.sessionId, "cursor-conflict");
        this.#settleCommand(operation, new ClientCoreError("RESYNC_REQUIRED", "Snapshot cursor relation was invalid"));
        return;
      }
      try {
        await this.#replica.replaceSnapshot({
          scope: expected.tuple.scope,
          session: message.result.session,
          events: message.result.events,
          throughCursor: message.result.throughCursor,
          truncatedBefore: message.result.truncatedBefore,
        });
      } catch {
        if (!this.#isCurrentCommand(operation)) return;
        await this.#enterResync(expected.tuple.scope, message.result.session.sessionId, "storage-failure");
        this.#settleCommand(operation, new ClientCoreError("REPLICA_WRITE_FAILED", "Snapshot transaction did not commit"));
        return;
      }
      if (!this.#isCurrentCommand(operation)) return;
      this.#resyncSessions.delete(message.result.session.sessionId);
      if (this.#state.phase === "resync-required" && this.#resyncSessions.size === 0) {
        this.#state = reduceClientState(this.#state, { type: "resync-cleared" });
      }
    }

    if (message.outcome === "success" && message.result.command === "session.subscribe") {
      const sessionId = message.result.sessionId;
      const afterCursor = expected.payload.command === "session.subscribe" ? expected.payload.afterCursor : null;
      if (!cursorSequenceMatches(message.result.replay, afterCursor, message.result.throughCursor)) {
        await this.#enterResync(expected.tuple.scope, sessionId, "cursor-conflict");
        this.#settleCommand(operation, new ClientCoreError("RESYNC_REQUIRED", "Subscription replay cursor relation was invalid"));
        return;
      }
      let result: ReplicaAppendResult;
      try {
        result = await this.#replica.append({ scope: expected.tuple.scope, sessionId, expectedAfterCursor: afterCursor, events: message.result.replay });
      } catch {
        if (!this.#isCurrentCommand(operation)) return;
        await this.#enterResync(expected.tuple.scope, sessionId, "storage-failure");
        this.#settleCommand(operation, new ClientCoreError("REPLICA_WRITE_FAILED", "Replay transaction did not commit"));
        return;
      }
      if (!this.#isCurrentCommand(operation)) return;
      const conflict = classifyAppend(result);
      if (conflict !== null || (result.kind !== "conflict" && result.throughCursor !== message.result.throughCursor)) {
        await this.#enterResync(expected.tuple.scope, sessionId, conflict ?? "cursor-conflict");
        this.#settleCommand(operation, new ClientCoreError("RESYNC_REQUIRED", "Subscription replay was not continuous"));
        return;
      }
      this.#subscriptions.set(message.result.subscriptionId, {
        scope: expected.tuple.scope,
        connectionEpoch: expected.tuple.connectionEpoch,
        subscriptionId: message.result.subscriptionId,
        sessionId,
        throughCursor: message.result.throughCursor,
      });
    }

    if (message.outcome === "error" && message.error.code === "RESYNC_REQUIRED") {
      await this.#enterResync(expected.tuple.scope, sessionForPayload(expected.payload) ?? "unknown", "server-required");
    }
    this.#settleCommand(operation, message);
  }

  async #handleTimeline(message: Extract<MobileServerMessage, { type: "timeline.event" }>): Promise<void> {
    const route = this.#subscriptions.get(message.subscriptionId);
    const tuple = this.#state.authenticated;
    if (route === undefined || tuple === null || route.connectionEpoch !== this.#connectionEpoch || route.scope.bindingId !== message.bindingId || route.sessionId !== message.event.sessionId || !sameScope(route.scope, tuple.scope)) {
      if (tuple !== null) await this.#enterResync(tuple.scope, route?.sessionId ?? message.event.sessionId, "route-conflict");
      return this.#rejectFrame(message.type, "route");
    }
    if (this.#resyncSessions.has(route.sessionId)) return;
    let result: ReplicaAppendResult;
    try {
      result = await this.#replica.append({
        scope: route.scope,
        sessionId: route.sessionId,
        expectedAfterCursor: route.throughCursor,
        events: [message.event],
      });
    } catch {
      await this.#enterResync(route.scope, route.sessionId, "storage-failure");
      return;
    }
    const conflict = classifyAppend(result);
    if (conflict !== null) {
      await this.#enterResync(route.scope, route.sessionId, conflict);
      return;
    }
    if (result.kind !== "conflict") this.#subscriptions.set(route.subscriptionId, { ...route, throughCursor: result.throughCursor });
  }

  async #handleSubscriptionClosed(message: Extract<MobileServerMessage, { type: "session.subscription.closed" }>): Promise<void> {
    const route = this.#subscriptions.get(message.subscriptionId);
    if (route === undefined || route.scope.bindingId !== message.bindingId || route.sessionId !== message.sessionId || route.connectionEpoch !== this.#connectionEpoch) {
      return this.#rejectFrame(message.type, "route");
    }
    this.#subscriptions.delete(message.subscriptionId);
    if (message.reason === "revoked") {
      const metadata = this.#activeMetadata;
      if (metadata === null || !sameScope(metadata, route.scope)) return this.#rejectFrame(message.type, "tuple");
      this.#settleCommandsForCredentialTerminal();
      try {
        await Promise.all([this.#vault.delete(route.scope, metadata.vaultRevision), this.#replica.clearBinding(route.scope)]);
        if (route.connectionEpoch !== this.#connectionEpoch) return;
        this.#activeMetadata = null;
        this.#subscriptions.clear();
        this.#resyncSessions.clear();
        this.#state = reduceClientState(this.#state, { type: "revoked", reason: "subscription-revoked" });
      } catch {
        if (route.connectionEpoch === this.#connectionEpoch) {
          this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: "subscription-revoke-cleanup-failed" });
        }
      }
      return;
    }
    if (message.reason !== "session-ended" && message.reason !== "cancelled") {
      await this.#enterResync(route.scope, route.sessionId, "subscription-closed");
    }
  }

  async #handlePresenceRevoked(message: Extract<MobileServerMessage, { type: "presence.changed"; subject: "mobile" }>): Promise<void> {
    const tuple = this.#state.authenticated;
    const metadata = this.#activeMetadata;
    if (tuple === null || metadata === null || tuple.scope.bindingId !== message.bindingId || tuple.scope.instanceId !== message.instanceId) return this.#rejectFrame(message.type, "tuple");
    this.#settleCommandsForCredentialTerminal();
    try {
      await Promise.all([this.#vault.delete(tuple.scope, metadata.vaultRevision), this.#replica.clearBinding(tuple.scope)]);
      if (tuple.connectionEpoch !== this.#connectionEpoch) return;
      this.#activeMetadata = null;
      this.#state = reduceClientState(this.#state, { type: "revoked", reason: "presence-revoked" });
    } catch {
      if (tuple.connectionEpoch !== this.#connectionEpoch) return;
      this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: "presence-revoke-cleanup-failed" });
    }
  }

  async #handleBridgeError(message: Extract<MobileServerMessage, { type: "bridge.error" }>): Promise<void> {
    const correlatedEntry = message.requestId === null
      ? undefined
      : [...this.#singletons.entries()].find(([, candidate]) => candidate.requestId === message.requestId);
    const correlatedName = correlatedEntry?.[0];
    const correlated = correlatedEntry?.[1];
    const scope = this.#state.authenticated?.scope ?? operationScope(correlated);

    if (message.code === "TOKEN_REVOKED" && scope !== null) {
      this.#settleCommandsForCredentialTerminal();
      const metadata = this.#activeMetadata;
      const epoch = this.#connectionEpoch;
      try {
        await Promise.all([
          this.#vault.delete(scope, metadata !== null && sameScope(metadata, scope) ? metadata.vaultRevision : null),
          this.#replica.clearBinding(scope),
        ]);
        if (epoch !== this.#connectionEpoch || this.#state.phase === "closed") return;
        if (correlatedName !== undefined && correlated !== undefined) this.#finishSingleton(correlatedName, correlated, "rejected");
        this.#activeMetadata = null;
        this.#subscriptions.clear();
        this.#resyncSessions.clear();
        this.#state = reduceClientState(this.#state, { type: "revoked", reason: "bridge-token-revoked" });
        correlated?.reject(new ClientCoreError(message.code, `Bridge rejected ${correlatedName ?? "operation"}`));
      } catch (error) {
        if (epoch !== this.#connectionEpoch || this.#state.phase === "closed") return;
        if (correlatedName !== undefined && correlated !== undefined) this.#finishSingleton(correlatedName, correlated, "rejected");
        this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: "bridge-revoke-cleanup-failed" });
        correlated?.reject(error);
      }
      return;
    }

    if (message.code === "TOKEN_EXPIRED" && scope !== null) {
      this.#settleCommandsForCredentialTerminal();
      if (correlatedName !== undefined && correlated !== undefined) this.#finishSingleton(correlatedName, correlated, "rejected");
      this.#state = reduceClientState(this.#state, { type: "token-expired", reason: "bridge-token-expired" });
      correlated?.reject(new ClientCoreError(message.code, `Bridge rejected ${correlatedName ?? "operation"}`));
      return;
    }

    if (correlatedName === undefined || correlated === undefined) {
      if (message.requestId !== null) this.#rejectFrame(message.type, "uncorrelated");
      return;
    }
    this.#finishSingleton(correlatedName, correlated, "rejected");
    if (message.code === "DEPLOYMENT_MISMATCH" && (this.#state.phase === "negotiating" || this.#state.phase === "authenticating" || this.#state.phase === "reconnecting")) {
      this.#state = reduceClientState(this.#state, { type: "deployment-mismatch", reason: "bridge-error" });
    } else if (correlatedName === "negotiate" && this.#state.phase === "negotiating") {
      this.#state = reduceClientState(this.#state, { type: "negotiate-failed", reason: message.code });
    } else if (correlatedName === "pair" && this.#state.phase === "pairing") {
      this.#state = reduceClientState(this.#state, { type: "pair-failed", reason: message.code });
    } else if (correlatedName === "authenticate" && this.#state.phase === "authenticating") {
      const credentialTerminal = message.code === "TOKEN_INVALID" || message.code === "UNAUTHORIZED" || message.code === "BINDING_NOT_FOUND";
      this.#state = credentialTerminal
        ? reduceClientState(this.#state, { type: "credential-unknown", reason: `authenticate-${message.code.toLowerCase()}` })
        : reduceClientState(this.#state, { type: "auth-failed", reason: message.code });
    } else if ((correlatedName === "rotate" || correlatedName === "revoke") && this.#state.phase === "authenticated") {
      this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: `${correlatedName}-${message.code.toLowerCase()}` });
    }
    correlated.reject(new ClientCoreError(message.code, `Bridge rejected ${correlatedName}`));
  }

  async #handleClose(connectionEpoch: number, code: number): Promise<void> {
    if (connectionEpoch !== this.#connectionEpoch || this.#state.phase === "closed") return;
    this.#connection = null;
    this.#subscriptions.clear();
    const scope = this.#state.scope;
    const credentialMutationInFlight = this.#singletons.has("rotate") || this.#singletons.has("revoke");
    const protocolTerminal = code === CLOSE_CODES.protocolError || code === CLOSE_CODES.unauthorized || code === CLOSE_CODES.forbidden || code === CLOSE_CODES.payloadTooLarge;
    const closeClass = code === CLOSE_CODES.revoked ? "revoked" : code === CLOSE_CODES.expired ? "expired" : protocolTerminal ? "terminal" : "transient";
    this.#logger.write("warn", { event: "connection.closed", connectionEpoch, closeClass });
    this.#invalidateConnection("rejected");
    if (code === CLOSE_CODES.revoked && scope !== null) {
      const metadata = this.#activeMetadata;
      try {
        await Promise.all([this.#vault.delete(scope, metadata?.vaultRevision ?? null), this.#replica.clearBinding(scope)]);
        this.#state = reduceClientState(this.#state, { type: "revoked", reason: "terminal-close" });
      } catch {
        this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: "terminal-close-cleanup-failed" });
      }
      return;
    }
    if (code === CLOSE_CODES.expired && scope !== null) {
      this.#state = reduceClientState(this.#state, { type: "token-expired", reason: "terminal-close" });
      return;
    }
    if (protocolTerminal) {
      if (scope !== null && ["authenticated", "authenticating", "credential-installed", "reconnecting", "resync-required"].includes(this.#state.phase)) {
        this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: `terminal-close-${code}` });
      } else if (["negotiating", "connected", "pairing"].includes(this.#state.phase)) {
        this.#state = reduceClientState(this.#state, { type: "connection-lost", reason: `terminal-close-${code}` });
      }
      return;
    }
    if (credentialMutationInFlight && scope !== null) {
      this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: "credential-mutation-interrupted" });
      return;
    }
    if (scope !== null && this.#state.phase !== "credential-unknown") {
      this.#scheduleReconnect(scope);
    } else if (["negotiating", "connected", "pairing", "credential-installed", "authenticating", "authenticated", "resync-required"].includes(this.#state.phase)) {
      this.#state = reduceClientState(this.#state, { type: "connection-lost", reason: "transport-interrupted" });
    }
  }

  #scheduleReconnect(scope: BindingScope): void {
    if (this.#reconnectAttempt >= this.#reconnectDelaysMs.length) {
      this.#logger.write("error", { event: "reconnect.exhausted", attempts: this.#reconnectAttempt });
      return;
    }
    const attempt = ++this.#reconnectAttempt;
    const delayMs = this.#reconnectDelaysMs[attempt - 1];
    if (delayMs === undefined) return;
    const nextEpoch = this.#connectionEpoch + 1;
    this.#state = reduceClientState(this.#state, { type: "reconnect", connectionEpoch: nextEpoch, scope });
    this.#connectionEpoch = nextEpoch;
    this.#logger.write("info", { event: "reconnect.scheduled", attempt, delayMs });
    this.#reconnectHandle = this.#scheduler.set(delayMs, () => {
      this.#reconnectHandle = null;
      void this.#openReconnect(scope, nextEpoch);
    });
  }

  async #openReconnect(scope: BindingScope, epoch: number): Promise<void> {
    try {
      const connection = await this.#openTransportWithDeadline(this.#factory.open(scope.origin, BRIDGE_ENDPOINTS.mobile, {
        connectionEpoch: epoch,
        onFrame: (frame) => this.#queueFrame(epoch, frame),
        onClose: (code) => this.#queueClose(epoch, code),
      }));
      if (epoch !== this.#connectionEpoch || this.#state.phase !== "reconnecting") {
        connection.close(1000, "superseded");
        return;
      }
      this.#connection = connection;
      this.#state = reduceClientState(this.#state, { type: "socket-open", connectionEpoch: epoch });
      const accepted = await this.#negotiateForReconnect(scope.deploymentId);
      if (accepted.deploymentId !== scope.deploymentId) return;
      await this.authenticate(scope);
    } catch {
      if (epoch === this.#connectionEpoch && !["closed", "revoked", "token-expired", "deployment-mismatch", "credential-unknown"].includes(this.#state.phase)) {
        this.#scheduleReconnect(scope);
      }
    }
  }

  #negotiateForReconnect(expectedDeploymentId: string): Promise<Accepted> {
    const requestId = this.#nextUniqueId();
    const operation = this.#startSingleton<Accepted, { readonly expectedDeploymentId: string }>("negotiate", requestId, { expectedDeploymentId });
    try {
      this.#send({ type: "deployment.negotiate", endpoint: "mobile", supportedVersions: [BRIDGE_PROTOCOL_VERSION], clientVersion: this.#clientVersion, requestId, version: BRIDGE_PROTOCOL_VERSION });
    } catch (error) {
      this.#finishSingleton("negotiate", operation, "rejected");
      this.#state = reduceClientState(this.#state, { type: "negotiate-failed", reason: "send-failed" });
      operation.reject(error);
    }
    return operation.promise;
  }

  async #enterResync(scope: BindingScope, sessionId: string, reason: ResyncReason): Promise<void> {
    this.#resyncSessions.add(sessionId);
    try {
      await this.#replica.markResyncRequired(scope, sessionId, reason);
    } catch {
      // The in-memory terminal gate is still mandatory. A durable adapter must
      // detect continuity loss again on restart rather than infer recovery.
    }
    if (this.#state.phase === "authenticated" || this.#state.phase === "resync-required") {
      this.#state = reduceClientState(this.#state, { type: "resync-required", reason });
    }
    this.#logger.write("warn", { event: "replica.resync-required", sessionId, reason });
  }

  #resultMatchesPayload(payload: CommandPayload, result: Extract<CommandResultBody, { outcome: "success" }>["result"]): boolean {
    if (payload.command !== result.command) return false;
    if ("sessionId" in payload) {
      if (result.command === "session.snapshot") return payload.sessionId === result.session.sessionId && result.events.every((event) => event.sessionId === payload.sessionId);
      if (result.command === "session.subscribe") return payload.sessionId === result.sessionId && result.replay.every((event) => event.sessionId === payload.sessionId);
      if (result.command === "session.send-message" || result.command === "session.cancel") return true;
    }
    return true;
  }

  #assertNoCredentialMutation(nextOperation: "connect" | "rotate" | "revoke"): void {
    if (this.#singletons.has("rotate") || this.#singletons.has("revoke")) {
      throw new ClientCoreError("SINGLE_FLIGHT", `${nextOperation} is blocked while a credential mutation is in flight`);
    }
  }

  #requireAuthenticatedForCommand(payload: CommandPayload): AuthenticatedTuple {
    if (this.#state.phase === "resync-required") {
      if (payload.command !== "session.snapshot") throw new ClientCoreError("RESYNC_REQUIRED", "Only a replacement snapshot is allowed during resync");
    } else if (this.#state.phase !== "authenticated") {
      throw new ClientCoreError("NOT_AUTHENTICATED", "Commands require an authenticated tuple");
    }
    return this.#requireAuthenticated();
  }

  #requireAuthenticated(): AuthenticatedTuple {
    const tuple = this.#state.authenticated;
    if (tuple === null || tuple.connectionEpoch !== this.#connectionEpoch || this.#connection === null) {
      throw new ClientCoreError("NOT_AUTHENTICATED", "Operation requires the exact authenticated tuple and current connection epoch");
    }
    if (this.#activeMetadata === null || !sameScope(this.#activeMetadata, tuple.scope)) {
      throw new ClientCoreError("CREDENTIAL_MISSING", "Authenticated state has no exact tuple credential metadata");
    }
    if (this.#activeMetadata.tokenExpiresAtMs <= this.#scheduler.now()) {
      this.#settleCommandsForCredentialTerminal();
      this.#state = reduceClientState(this.#state, { type: "token-expired", reason: "local-expiry" });
      throw new ClientCoreError("TOKEN_EXPIRED", "Binding credential expired before the operation began");
    }
    return tuple;
  }

  #requireActiveMetadata(scope: BindingScope): BindingMetadata {
    if (this.#activeMetadata === null || !sameScope(this.#activeMetadata, scope)) throw new ClientCoreError("CREDENTIAL_MISSING", "No exact tuple credential metadata is active");
    return this.#activeMetadata;
  }

  #assertNegotiatedScope(scope: BindingScope): void {
    if (this.#origin === null || this.#state.deploymentId === null || canonicalBridgeOrigin(scope.origin) !== this.#origin || scope.deploymentId !== this.#state.deploymentId) {
      throw new ClientCoreError("TUPLE_MISMATCH", "Binding origin/deployment does not match the negotiated connection");
    }
  }

  #requirePhase(...phases: readonly ClientState["phase"][]): void {
    if (!phases.includes(this.#state.phase)) throw new ClientCoreError("INVALID_STATE", `Operation is not allowed in ${this.#state.phase}`);
  }

  #send(message: MobileClientMessage): void {
    if (this.#connection === null) throw new ClientCoreError("NOT_CONNECTED", "Bridge transport is not connected");
    this.#connection.send(serializeBridgeMessage(message));
  }

  #startSingleton<T, Expected>(name: OperationName, requestId: string, expected: Expected): Operation<T, Expected> {
    if (this.#singletons.has(name)) throw new ClientCoreError("SINGLE_FLIGHT", `${name} is already in flight`);
    const operation = this.#beginOperation<T, Expected>(name, requestId, expected);
    this.#singletons.set(name, operation);
    return operation;
  }

  #beginOperation<T, Expected>(name: OperationName, requestId: string, expected: Expected): Operation<T, Expected> {
    const pending = deferred<T>();
    const operationEpoch = ++this.#operationEpoch;
    const connectionEpoch = this.#connectionEpoch;
    const deadline = this.#scheduler.set(this.#operationDeadlineMs, () => this.#operationDeadline(name, operationEpoch, connectionEpoch, requestId));
    this.#logger.write("info", { event: "operation.started", operation: name, operationEpoch, connectionEpoch });
    return { ...pending, name, operationEpoch, connectionEpoch, requestId, expected, deadline };
  }

  #operationDeadline(name: OperationName, operationEpoch: number, connectionEpoch: number, requestId: string): void {
    if (name === "command") {
      const command = this.#commands.get(requestId);
      if (command === undefined || command.operationEpoch !== operationEpoch || command.connectionEpoch !== connectionEpoch) return;
      this.#commands.delete(requestId);
      this.#logger.write("warn", { event: "operation.settled", operation: name, operationEpoch, outcome: "deadline" });
      const mutating = command.expected.payload.command === "session.send-message" || command.expected.payload.command === "session.cancel";
      command.resolve({
        bindingId: command.expected.tuple.scope.bindingId,
        commandId: command.expected.commandId,
        outcome: "error",
        completedAtMs: this.#scheduler.now(),
        command: command.expected.payload.command,
        error: mutating
          ? { code: "DELIVERY_UNKNOWN", retryable: false, retryAfterMs: null }
          : { code: "UNAVAILABLE", retryable: true, retryAfterMs: null },
      });
      return;
    }
    const operation = this.#singletons.get(name);
    if (operation === undefined || operation.operationEpoch !== operationEpoch || operation.connectionEpoch !== connectionEpoch || operation.requestId !== requestId) return;
    this.#singletons.delete(name);
    this.#logger.write("warn", { event: "operation.settled", operation: name, operationEpoch, outcome: "deadline" });
    if (name === "negotiate" && this.#state.phase === "negotiating") {
      this.#connection?.close(1000, "negotiate-deadline");
      this.#connection = null;
      this.#state = reduceClientState(this.#state, { type: "negotiate-failed", reason: "deadline" });
    } else if (name === "pair" && this.#state.phase === "pairing") {
      this.#state = reduceClientState(this.#state, { type: "pair-failed", reason: "deadline" });
    } else if (name === "authenticate" && this.#state.phase === "authenticating") {
      this.#state = reduceClientState(this.#state, { type: "auth-failed", reason: "deadline" });
    } else if ((name === "rotate" || name === "revoke") && this.#state.phase === "authenticated") {
      this.#state = reduceClientState(this.#state, { type: "credential-unknown", reason: `${name}-deadline` });
    }
    operation.reject(new ClientCoreError("DEADLINE", `${name} exceeded its deadline`));
  }

  #getSingleton<T, Expected>(name: OperationName): Operation<T, Expected> | null {
    return (this.#singletons.get(name) as Operation<T, Expected> | undefined) ?? null;
  }

  #isCurrentSingleton(name: OperationName, operation: AnyOperation): boolean {
    return this.#singletons.get(name) === operation && operation.connectionEpoch === this.#connectionEpoch && this.#state.phase !== "closed";
  }

  #isCurrentCommand(operation: Operation<CommandResultBody, CommandExpected>): boolean {
    return this.#commands.get(operation.expected.commandId) === operation && operation.connectionEpoch === this.#connectionEpoch;
  }

  #finishSingleton(name: OperationName, operation: AnyOperation, outcome: "success" | "rejected" | "superseded"): void {
    if (this.#singletons.get(name) !== operation) return;
    this.#singletons.delete(name);
    this.#scheduler.clear(operation.deadline);
    this.#logger.write(outcome === "success" ? "info" : "warn", { event: "operation.settled", operation: name, operationEpoch: operation.operationEpoch, outcome });
  }

  #settleCommandsForCredentialTerminal(): void {
    for (const operation of this.#commands.values()) {
      this.#scheduler.clear(operation.deadline);
      const mutating = operation.expected.payload.command === "session.send-message" || operation.expected.payload.command === "session.cancel";
      operation.resolve({
        bindingId: operation.expected.tuple.scope.bindingId,
        commandId: operation.expected.commandId,
        outcome: "error",
        completedAtMs: this.#scheduler.now(),
        command: operation.expected.payload.command,
        error: mutating
          ? { code: "DELIVERY_UNKNOWN", retryable: false, retryAfterMs: null }
          : { code: "NOT_AUTHORIZED", retryable: false, retryAfterMs: null },
      });
      this.#logger.write("warn", { event: "operation.settled", operation: "command", operationEpoch: operation.operationEpoch, outcome: "rejected" });
    }
    this.#commands.clear();
  }

  #settleCommand(operation: Operation<CommandResultBody, CommandExpected>, result: CommandResultBody | Error): void {
    if (!this.#isCurrentCommand(operation)) return;
    this.#commands.delete(operation.expected.commandId);
    this.#scheduler.clear(operation.deadline);
    this.#logger.write(result instanceof Error ? "warn" : "info", { event: "operation.settled", operation: "command", operationEpoch: operation.operationEpoch, outcome: result instanceof Error ? "rejected" : "success" });
    if (result instanceof Error) operation.reject(result);
    else operation.resolve(result);
  }

  #invalidateConnection(outcome: "rejected" | "superseded"): void {
    for (const [name, operation] of this.#singletons) {
      this.#singletons.delete(name);
      this.#scheduler.clear(operation.deadline);
      operation.reject(new ClientCoreError("CONNECTION_REPLACED", "Operation connection epoch is no longer current"));
      this.#logger.write("warn", { event: "operation.settled", operation: name, operationEpoch: operation.operationEpoch, outcome });
    }
    for (const operation of this.#commands.values()) {
      this.#scheduler.clear(operation.deadline);
      const mutating = operation.expected.payload.command === "session.send-message" || operation.expected.payload.command === "session.cancel";
      operation.resolve({
        bindingId: operation.expected.tuple.scope.bindingId,
        commandId: operation.expected.commandId,
        outcome: "error",
        completedAtMs: this.#scheduler.now(),
        command: operation.expected.payload.command,
        error: mutating ? { code: "DELIVERY_UNKNOWN", retryable: false, retryAfterMs: null } : { code: "UNAVAILABLE", retryable: true, retryAfterMs: null },
      });
    }
    this.#commands.clear();
    this.#subscriptions.clear();
  }

  #rejectFrame(frameType: FrameType, reason: "uncorrelated" | "tuple" | "route"): void {
    this.#logger.write("warn", { event: "frame.rejected", frameType, reason, connectionEpoch: this.#connectionEpoch });
  }

  #nextUniqueId(): string {
    return this.#claimId(this.#ids.next());
  }

  #claimId(id: string): string {
    if (this.#usedIds.has(id)) throw new ClientCoreError("DUPLICATE_ID", "ID reuse is forbidden within a client-core lifetime");
    this.#usedIds.add(id);
    return id;
  }

  #cancelReconnect(): void {
    if (this.#reconnectHandle !== null) this.#scheduler.clear(this.#reconnectHandle);
    this.#reconnectHandle = null;
  }

  #openTransportWithDeadline(promise: Promise<BridgeTransportConnection>): Promise<BridgeTransportConnection> {
    return new Promise<BridgeTransportConnection>((resolve, reject) => {
      let settled = false;
      const handle = this.#scheduler.set(this.#connectDeadlineMs, () => {
        if (settled) return;
        settled = true;
        reject(new ClientCoreError("CONNECT_DEADLINE", "Transport open deadline exceeded"));
      });
      promise.then(
        (connection) => {
          if (settled) {
            connection.close(1000, "open-deadline");
            return;
          }
          settled = true;
          this.#scheduler.clear(handle);
          resolve(connection);
        },
        (error: unknown) => {
          if (settled) return;
          settled = true;
          this.#scheduler.clear(handle);
          reject(error);
        },
      );
    });
  }
}
