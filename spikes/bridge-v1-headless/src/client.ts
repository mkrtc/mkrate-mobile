import {
  BRIDGE_ENDPOINTS,
  BRIDGE_PROTOCOL_VERSION,
  COMMAND_CAPABILITIES,
  CREDENTIAL_DELIVERY_OUTCOMES,
  CLOSE_CODES,
  type CommandCapability,
  type CommandPayload,
  type CommandResultBody,
  type MobileClientMessage,
  type MobileServerMessage,
  parseManualCode,
  parseMobileServerMessage,
  parsePairingQrPayload,
  serializeBridgeMessage,
  type TimelineEvent,
} from "@mkrate/bridge-protocol";
import { assertBridgeUrlProfile, mobileEndpointUrl, type BridgeUrlProfileOptions } from "./bridgeUrl.js";
import { AmbiguousSendError, BridgeClientError, BridgeProtocolError, CapabilityDeniedError } from "./errors.js";
import { genCommandId, genDeviceId, genIdempotencyKey, genPairingRequestId, genRequestId } from "./ids.js";
import { assertNoRawSecret, redactForLog } from "./redact.js";
import type { ConnectionState } from "./state.js";
import { TimelineStore } from "./timeline.js";
import type { Clock, WebSocketFactory, WebSocketLike } from "./transport.js";
import { defaultWebSocketFactory, systemClock } from "./transport.js";
import type { CredentialVault, StoredBinding } from "./vault.js";

export type BindingDeliveryOutcome =
  | typeof CREDENTIAL_DELIVERY_OUTCOMES.received
  | typeof CREDENTIAL_DELIVERY_OUTCOMES.unknown;

export interface ClientLogger {
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

export class BufferLogger implements ClientLogger {
  readonly entries: Array<{ readonly level: "info" | "warn" | "error"; readonly event: string; readonly fields: Record<string, unknown> }> = [];
  readonly #secrets: string[];

  constructor(secrets: readonly string[] = []) {
    this.#secrets = [...secrets];
  }

  addSecret(secret: string): void {
    if (secret.length > 0) this.#secrets.push(secret);
  }

  info(event: string, fields: Record<string, unknown> = {}): void {
    this.#append("info", event, fields);
  }

  warn(event: string, fields: Record<string, unknown> = {}): void {
    this.#append("warn", event, fields);
  }

  error(event: string, fields: Record<string, unknown> = {}): void {
    this.#append("error", event, fields);
  }

  #append(level: "info" | "warn" | "error", event: string, fields: Record<string, unknown>): void {
    const redacted = redactForLog(fields);
    const serialized = JSON.stringify({ level, event, fields: redacted });
    assertNoRawSecret(serialized, this.#secrets);
    this.entries.push({ level, event, fields: redacted });
  }
}

export interface IdGenerator {
  requestId(): string;
  pairingRequestId(): string;
  commandId(): string;
  idempotencyKey(): string;
  deviceId(): string;
}

export const randomIds: IdGenerator = {
  requestId: genRequestId,
  pairingRequestId: genPairingRequestId,
  commandId: genCommandId,
  idempotencyKey: genIdempotencyKey,
  deviceId: genDeviceId,
};

export interface MobileBridgeClientOptions extends BridgeUrlProfileOptions {
  readonly bridgeUrl: string;
  readonly vault: CredentialVault;
  readonly webSocketFactory?: WebSocketFactory;
  readonly clock?: Clock;
  readonly logger?: ClientLogger;
  readonly ids?: IdGenerator;
  readonly clientVersion?: string;
}

interface PendingRequest<T> {
  readonly requestId: string;
  readonly resolve: (value: T) => void;
  readonly reject: (reason: unknown) => void;
}

interface PendingCommand {
  readonly commandId: string;
  readonly command: CommandPayload["command"];
  readonly bindingId: string;
  readonly resolve: (value: CommandResultBody) => void;
  readonly reject: (reason: unknown) => void;
}

type CommandSuccessResult = Extract<CommandResultBody, { outcome: "success" }>;
type CommandErrorResult = Extract<CommandResultBody, { outcome: "error" }>;
export type SendTextMessageResult =
  | (Omit<CommandErrorResult, "command"> & { readonly command: "session.send-message" })
  | (Omit<CommandSuccessResult, "result"> & {
      readonly result: Extract<CommandSuccessResult["result"], { command: "session.send-message" }>;
    });

interface PendingPairing {
  readonly requestId: string;
  readonly pairingRequestId: string;
  readonly resolve: (value: StoredBinding) => void;
  readonly reject: (reason: unknown) => void;
}

export interface PairingRequestOptions {
  readonly deviceName: string;
  readonly requestedCapabilities?: readonly CommandCapability[];
  readonly deviceId?: string;
}

export interface ManualPairingOptions extends PairingRequestOptions {
  readonly deploymentId: string;
  readonly instanceId: string;
  readonly manualCode: string;
}

export interface CommandSendOptions {
  readonly idempotencyKey?: string;
  readonly commandId?: string;
}

function allCapabilities(): readonly CommandCapability[] {
  return COMMAND_CAPABILITIES;
}

function hasCapability(capabilities: readonly CommandCapability[], capability: CommandCapability): boolean {
  return capabilities.includes(capability);
}

function parseWireMessage(data: string): MobileServerMessage {
  return parseMobileServerMessage(data);
}

function commandName(result: CommandResultBody): CommandPayload["command"] {
  if (result.outcome === "success") return result.result.command;
  return result.command;
}

export class MobileBridgeClient {
  readonly bridgeUrl: URL;
  readonly timeline = new TimelineStore();
  readonly #vault: CredentialVault;
  readonly #socketFactory: WebSocketFactory;
  readonly #clock: Clock;
  readonly #logger: ClientLogger;
  readonly #ids: IdGenerator;
  readonly #clientVersion: string;
  #socket: WebSocketLike | null = null;
  #state: ConnectionState = { kind: "idle" };
  #deploymentId: string | null = null;
  #activeBinding: StoredBinding | null = null;
  #connectionId: string | null = null;
  #negotiate: PendingRequest<Extract<MobileServerMessage, { type: "deployment.accepted" }>> | null = null;
  #auth: PendingRequest<Extract<MobileServerMessage, { type: "mobile.authenticated" }>> | null = null;
  #rotation: PendingRequest<Extract<MobileServerMessage, { type: "mobile.token.rotated" }>> | null = null;
  #revoke: PendingRequest<Extract<MobileServerMessage, { type: "mobile.revoked" }>> | null = null;
  #pairing: PendingPairing | null = null;
  readonly #commands = new Map<string, PendingCommand>();

  constructor(options: MobileBridgeClientOptions) {
    this.bridgeUrl = assertBridgeUrlProfile(options.bridgeUrl, options);
    this.#vault = options.vault;
    this.#socketFactory = options.webSocketFactory ?? defaultWebSocketFactory;
    this.#clock = options.clock ?? systemClock;
    this.#logger = options.logger ?? new BufferLogger();
    this.#ids = options.ids ?? randomIds;
    this.#clientVersion = options.clientVersion ?? "0.0.0-headless";
  }

  get state(): ConnectionState {
    return this.#state;
  }

  get deploymentId(): string | null {
    return this.#deploymentId;
  }

  get activeBinding(): StoredBinding | null {
    return this.#activeBinding;
  }

  async connect(expectedDeploymentId?: string): Promise<Extract<MobileServerMessage, { type: "deployment.accepted" }>> {
    if (this.#socket !== null) {
      const previous = this.#socket;
      this.#socket = null;
      this.#settleInterruptedOperations(new BridgeClientError("Bridge connection was replaced"), "reconnect");
      previous.close(1000, "reconnect");
    }
    this.#state = { kind: "connecting", bridgeUrl: this.bridgeUrl.toString() };
    const socketUrl = mobileEndpointUrl(this.bridgeUrl, BRIDGE_ENDPOINTS.mobile);
    const socket = this.#socketFactory(socketUrl);
    this.#socket = socket;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const rejectOpen = (message: string) => {
        if (settled) return;
        settled = true;
        if (this.#socket === socket) this.#socket = null;
        this.#state = { kind: "connection-interrupted", operation: "connect" };
        reject(new BridgeClientError(message));
      };
      socket.onopen = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      socket.onerror = () => rejectOpen("WebSocket connection failed");
      socket.onclose = () => rejectOpen("WebSocket closed before connection opened");
    });
    if (this.#socket !== socket) throw new BridgeClientError("Bridge connection was interrupted");
    this.#wireSocket(socket);
    const accepted = await this.#negotiateDeployment();
    if (expectedDeploymentId !== undefined && accepted.deploymentId !== expectedDeploymentId) {
      this.#state = { kind: "deployment-mismatch", expected: expectedDeploymentId, actual: accepted.deploymentId };
      throw new BridgeProtocolError("DEPLOYMENT_MISMATCH", "Bridge deploymentId did not match the configured binding/profile");
    }
    return accepted;
  }

  async pairWithQr(qrPayload: string, options: PairingRequestOptions): Promise<StoredBinding> {
    const qr = parsePairingQrPayload(qrPayload);
    const expectedUrl = assertBridgeUrlProfile(qr.bridgeUrl, { allowInsecureLoopback: this.bridgeUrl.protocol === "ws:" });
    if (expectedUrl.toString() !== this.bridgeUrl.toString()) {
      throw new BridgeClientError("QR Bridge URL does not match the configured Bridge URL");
    }
    await this.connect(qr.deploymentId);
    return this.#sendPairingRequest(
      {
        method: "qr",
        deploymentId: qr.deploymentId,
        instanceId: qr.instanceId,
        pairingSessionId: qr.pairingSessionId,
        pairingSecret: qr.pairingSecret,
      },
      options,
    );
  }

  async pairWithManual(options: ManualPairingOptions): Promise<StoredBinding> {
    await this.connect(options.deploymentId);
    return this.#sendPairingRequest(
      {
        method: "manual",
        deploymentId: options.deploymentId,
        instanceId: options.instanceId,
        manualCode: parseManualCode(options.manualCode),
      },
      options,
    );
  }

  async authenticate(binding: StoredBinding): Promise<Extract<MobileServerMessage, { type: "mobile.authenticated" }>> {
    if (this.#socket === null) await this.connect(binding.deploymentId);
    if (this.#deploymentId !== null && this.#deploymentId !== binding.deploymentId) {
      this.#state = { kind: "deployment-mismatch", expected: binding.deploymentId, actual: this.#deploymentId };
      throw new BridgeProtocolError("DEPLOYMENT_MISMATCH", "Stored binding deploymentId does not match connected Bridge");
    }
    if (binding.tokenExpiresAtMs <= this.#clock.now()) {
      this.#state = { kind: "token-expired", bindingId: binding.bindingId };
      throw new BridgeProtocolError("TOKEN_EXPIRED", "Stored binding token is expired");
    }
    const requestId = this.#ids.requestId();
    const pending = this.#makePending<Extract<MobileServerMessage, { type: "mobile.authenticated" }>>(requestId);
    this.#auth = pending;
    this.#activeBinding = binding;
    this.#state = { kind: "authenticating", bindingId: binding.bindingId, requestId };
    try {
      this.#send({
        type: "mobile.auth",
        deploymentId: binding.deploymentId,
        instanceId: binding.instanceId,
        bindingId: binding.bindingId,
        bindingToken: binding.bindingToken,
        requestId,
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch {
      return pending.promise;
    }
    return pending.promise;
  }

  async reconnect(binding: StoredBinding, attempt = 1): Promise<Extract<MobileServerMessage, { type: "mobile.authenticated" }>> {
    this.#state = { kind: "reconnecting", bindingId: binding.bindingId, attempt };
    await this.connect(binding.deploymentId);
    return this.authenticate(binding);
  }

  async rotateToken(options: CommandSendOptions = {}): Promise<Extract<MobileServerMessage, { type: "mobile.token.rotated" }>> {
    const binding = this.#requireBinding(true);
    const requestId = this.#ids.requestId();
    const pending = this.#makePending<Extract<MobileServerMessage, { type: "mobile.token.rotated" }>>(requestId);
    this.#rotation = pending;
    try {
      this.#send({
        type: "mobile.token.rotate",
        deploymentId: binding.deploymentId,
        instanceId: binding.instanceId,
        bindingId: binding.bindingId,
        idempotencyKey: options.idempotencyKey ?? this.#ids.idempotencyKey(),
        currentToken: binding.bindingToken,
        requestId,
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch {
      return pending.promise;
    }
    return pending.promise;
  }

  async revoke(options: CommandSendOptions = {}): Promise<Extract<MobileServerMessage, { type: "mobile.revoked" }>> {
    const binding = this.#requireBinding();
    const requestId = this.#ids.requestId();
    const pending = this.#makePending<Extract<MobileServerMessage, { type: "mobile.revoked" }>>(requestId);
    this.#revoke = pending;
    try {
      this.#send({
        type: "mobile.revoke",
        deploymentId: binding.deploymentId,
        instanceId: binding.instanceId,
        bindingId: binding.bindingId,
        idempotencyKey: options.idempotencyKey ?? this.#ids.idempotencyKey(),
        requestId,
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch {
      return pending.promise;
    }
    return pending.promise;
  }

  listLocalWorkspaces(options?: CommandSendOptions): Promise<CommandResultBody> {
    return this.#sendCommand({ command: "workspace.list-local" }, options);
  }

  listSessions(workspaceId: string | null, options?: CommandSendOptions): Promise<CommandResultBody> {
    return this.#sendCommand({ command: "session.list", workspaceId }, options);
  }

  snapshotSession(sessionId: string, options?: CommandSendOptions): Promise<CommandResultBody> {
    return this.#sendCommand({ command: "session.snapshot", sessionId }, options);
  }

  subscribeSession(sessionId: string, afterCursor: string | null = null, options?: CommandSendOptions): Promise<CommandResultBody> {
    return this.#sendCommand({ command: "session.subscribe", sessionId, afterCursor }, options);
  }

  sendTextMessage(sessionId: string, text: string, options?: CommandSendOptions): Promise<SendTextMessageResult> {
    // Command/result correlation below guarantees a successful response carries
    // the exact session.send-message result without dropping its persisted ID.
    return this.#sendCommand({ command: "session.send-message", sessionId, text }, options) as Promise<SendTextMessageResult>;
  }

  cancelSession(sessionId: string, options?: CommandSendOptions): Promise<CommandResultBody> {
    return this.#sendCommand({ command: "session.cancel", sessionId }, options);
  }

  close(): void {
    const socket = this.#socket;
    this.#socket = null;
    this.#connectionId = null;
    this.#settleInterruptedOperations(new BridgeClientError("Mobile Bridge client closed"), "client-close");
    this.#state = { kind: "closed" };
    socket?.close(1000, "client-close");
  }

  #wireSocket(socket: WebSocketLike): void {
    socket.onmessage = (event) => {
      if (this.#socket !== socket) return;
      try {
        this.#handleMessage(parseWireMessage(event.data));
      } catch (error) {
        this.#logger.warn("message.rejected", { message: error instanceof Error ? error.message : String(error) });
      }
    };
    socket.onerror = () => this.#handleSocketInterruption(socket, 1006, "error");
    socket.onclose = (event) => this.#handleSocketInterruption(socket, event.code, "close");
  }

  #negotiateDeployment(): Promise<Extract<MobileServerMessage, { type: "deployment.accepted" }>> {
    const requestId = this.#ids.requestId();
    const pending = this.#makePending<Extract<MobileServerMessage, { type: "deployment.accepted" }>>(requestId);
    this.#negotiate = pending;
    this.#state = { kind: "negotiating", bridgeUrl: this.bridgeUrl.toString(), requestId };
    try {
      this.#send({
        type: "deployment.negotiate",
        endpoint: "mobile",
        supportedVersions: [BRIDGE_PROTOCOL_VERSION],
        clientVersion: this.#clientVersion,
        requestId,
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch {
      return pending.promise;
    }
    return pending.promise;
  }

  #sendPairingRequest(
    lookup: Extract<MobileClientMessage, { type: "pairing.request" }>["lookup"],
    options: PairingRequestOptions,
  ): Promise<StoredBinding> {
    const requestId = this.#ids.requestId();
    const pairingRequestId = this.#ids.pairingRequestId();
    const pending = this.#makePairingPending(requestId, pairingRequestId);
    this.#pairing = pending;
    this.#state = { kind: "pending-approval", pairingRequestId };
    try {
      this.#send({
        type: "pairing.request",
        pairingRequestId,
        lookup,
        deviceId: options.deviceId ?? this.#ids.deviceId(),
        deviceName: options.deviceName,
        requestedCapabilities: [...(options.requestedCapabilities ?? allCapabilities())],
        requestId,
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch {
      return pending.promise;
    }
    return pending.promise;
  }

  #sendCommand(payload: CommandPayload, options: CommandSendOptions = {}): Promise<CommandResultBody> {
    const binding = this.#requireBinding();
    if (!hasCapability(binding.grantedCapabilities, payload.command)) throw new CapabilityDeniedError(payload.command);
    const commandId = options.commandId ?? this.#ids.commandId();
    const idempotencyKey = options.idempotencyKey ?? this.#ids.idempotencyKey();
    const promise = new Promise<CommandResultBody>((resolve, reject) => {
      this.#commands.set(commandId, {
        commandId,
        command: payload.command,
        bindingId: binding.bindingId,
        resolve,
        reject,
      });
    });
    try {
      this.#send({
        type: "command.request",
        bindingId: binding.bindingId,
        commandId,
        idempotencyKey,
        sentAtMs: this.#clock.now(),
        payload,
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch {
      this.#commands.delete(commandId);
      // #send already rejected the command promise with an AmbiguousSendError.
      // Return that rejected promise instead of throwing a second error so the
      // caller observes one failure and no blind retry is attempted.
      return promise;
    }
    return promise;
  }

  #send(message: MobileClientMessage): void {
    if (this.#socket === null) throw new BridgeClientError("WebSocket is not connected");
    const serialized = serializeBridgeMessage(message);
    const secrets = [
      "bindingToken" in message ? message.bindingToken : "",
      "currentToken" in message ? message.currentToken : "",
      message.type === "pairing.request" && message.lookup.method === "qr" ? message.lookup.pairingSecret : "",
      message.type === "pairing.request" && message.lookup.method === "manual" ? message.lookup.manualCode : "",
    ];
    assertNoRawSecret(JSON.stringify(redactForLog(message as unknown as Record<string, unknown>)), secrets);
    try {
      this.#socket.send(serialized);
    } catch {
      this.#rejectPendingForMessage(message);
      throw new AmbiguousSendError("WebSocket send outcome is unknown; refusing blind retry", {
        requestId: "requestId" in message ? message.requestId : undefined,
        commandId: message.type === "command.request" ? message.commandId : undefined,
      });
    }
  }

  #rejectPendingForMessage(message: MobileClientMessage): void {
    const reason = new AmbiguousSendError("WebSocket send outcome is unknown; refusing blind retry", {
      requestId: "requestId" in message ? message.requestId : undefined,
      commandId: message.type === "command.request" ? message.commandId : undefined,
    });
    if ("requestId" in message) {
      if (this.#negotiate?.requestId === message.requestId) {
        this.#negotiate.reject(reason);
        this.#negotiate = null;
      }
      if (this.#auth?.requestId === message.requestId) {
        this.#auth.reject(reason);
        this.#auth = null;
      }
      if (this.#rotation?.requestId === message.requestId) {
        this.#rotation.reject(reason);
        this.#rotation = null;
      }
      if (this.#revoke?.requestId === message.requestId) {
        this.#revoke.reject(reason);
        this.#revoke = null;
      }
      if (this.#pairing?.requestId === message.requestId) {
        this.#pairing.reject(reason);
        this.#pairing = null;
      }
    }
    if (message.type === "command.request") {
      this.#commands.get(message.commandId)?.reject(reason);
      this.#commands.delete(message.commandId);
    }
  }

  #handleMessage(message: MobileServerMessage): void {
    this.#logger.info("message.received", { message });
    switch (message.type) {
      case "deployment.accepted":
        this.#deploymentId = message.deploymentId;
        if (this.#negotiate?.requestId === message.requestId) {
          this.#negotiate.resolve(message);
          this.#negotiate = null;
        }
        return;
      case "pairing.approved":
        void this.#handlePairingApproved(message);
        return;
      case "pairing.rejected":
        this.#handlePairingRejected(message);
        return;
      case "mobile.authenticated":
        this.#handleAuthenticated(message);
        return;
      case "mobile.token.rotated":
        void this.#handleTokenRotated(message);
        return;
      case "mobile.revoked":
        void this.#handleMobileRevoked(message);
        return;
      case "presence.changed":
        if (message.subject === "mobile" && this.#activeBinding?.bindingId === message.bindingId && message.state === "revoked") {
          void this.#handleRevoked(message.bindingId);
        }
        return;
      case "command.result":
        this.#handleCommandResult(message);
        return;
      case "timeline.event":
        this.#handleTimelineEvent(message.bindingId, message.event);
        return;
      case "session.subscription.closed":
        if (message.reason === "revoked") void this.#handleRevoked(message.bindingId);
        return;
      case "bridge.error":
        this.#handleBridgeError(message);
        return;
    }
  }

  async #handlePairingApproved(message: Extract<MobileServerMessage, { type: "pairing.approved" }>): Promise<void> {
    const pairing = this.#pairing;
    if (pairing === null || pairing.pairingRequestId !== message.pairingRequestId) {
      this.#logger.warn("pairing.approval.uncorrelated", { pairingRequestId: message.pairingRequestId });
      return;
    }
    const binding: StoredBinding = {
      deploymentId: message.deploymentId,
      instanceId: message.instanceId,
      bindingId: message.bindingId,
      bindingToken: message.bindingToken,
      tokenExpiresAtMs: message.tokenExpiresAtMs,
      grantedCapabilities: message.grantedCapabilities,
    };
    try {
      await this.#vault.put(binding);
      this.#activeBinding = binding;
      this.#state = { kind: "credential-received", bindingId: binding.bindingId };
      pairing.resolve(binding);
    } catch (error) {
      this.#state = { kind: "credential-unknown", bindingId: binding.bindingId, reason: error instanceof Error ? error.name : "VaultError" };
      pairing.reject(new BridgeClientError("Bridge credential was issued but local installation outcome is unknown"));
    } finally {
      this.#pairing = null;
    }
  }

  #handlePairingRejected(message: Extract<MobileServerMessage, { type: "pairing.rejected" }>): void {
    const pairing = this.#pairing;
    if (pairing === null || pairing.pairingRequestId !== message.pairingRequestId) return;
    this.#state = { kind: "pairing-rejected", pairingRequestId: message.pairingRequestId, reason: message.reason };
    pairing.reject(new BridgeProtocolError(message.reason, "Pairing request was rejected"));
    this.#pairing = null;
  }

  #handleAuthenticated(message: Extract<MobileServerMessage, { type: "mobile.authenticated" }>): void {
    if (this.#auth?.requestId !== message.requestId) return;
    const binding = this.#activeBinding;
    if (binding === null || binding.bindingId !== message.bindingId) return;
    this.#connectionId = message.connectionId;
    this.#activeBinding = { ...binding, tokenExpiresAtMs: message.tokenExpiresAtMs, grantedCapabilities: message.grantedCapabilities };
    this.#state = { kind: "authenticated", bindingId: message.bindingId, connectionId: message.connectionId };
    this.#auth.resolve(message);
    this.#auth = null;
  }

  async #handleTokenRotated(message: Extract<MobileServerMessage, { type: "mobile.token.rotated" }>): Promise<void> {
    const rotation = this.#rotation;
    if (rotation?.requestId !== message.requestId) return;
    const binding = this.#requireBinding(true);
    const rotated: StoredBinding = {
      ...binding,
      bindingToken: message.bindingToken,
      tokenExpiresAtMs: message.tokenExpiresAtMs,
    };
    try {
      await this.#vault.put(rotated);
    } catch (error) {
      this.#state = {
        kind: "credential-unknown",
        bindingId: binding.bindingId,
        reason: "rotation-vault-write-failed",
      };
      this.#logger.error("credential.install-failed", { operation: "rotate", bindingId: binding.bindingId });
      rotation.reject(new BridgeClientError("Rotated Bridge credential could not be installed; credential state is unknown"));
      this.#rotation = null;
      return;
    }

    this.#activeBinding = rotated;
    try {
      this.#send({
        type: "mobile.token.rotate-ack",
        deploymentId: rotated.deploymentId,
        instanceId: rotated.instanceId,
        bindingId: rotated.bindingId,
        rotationRequestId: message.requestId,
        requestId: this.#ids.requestId(),
        version: BRIDGE_PROTOCOL_VERSION,
      });
    } catch {
      // The new token is durable. A lost ack leaves the previous token valid
      // only until Bridge grace expiry and does not make the new token unknown.
      this.#logger.warn("transport.send-failed", { operation: "rotate-ack", bindingId: rotated.bindingId });
    }
    rotation.resolve(message);
    this.#rotation = null;
  }

  async #handleMobileRevoked(message: Extract<MobileServerMessage, { type: "mobile.revoked" }>): Promise<void> {
    const pending = this.#revoke?.requestId === message.requestId ? this.#revoke : null;
    if (pending !== null) this.#revoke = null;
    const deleted = await this.#handleRevoked(message.bindingId);
    if (pending === null) return;
    if (deleted) pending.resolve(message);
    else pending.reject(new BridgeClientError("Binding was revoked but local credential deletion failed"));
  }

  async #handleRevoked(bindingId: string): Promise<boolean> {
    this.#activeBinding = null;
    try {
      await this.#vault.delete(bindingId);
      this.#state = { kind: "revoked", bindingId };
      return true;
    } catch {
      this.#state = { kind: "credential-unknown", bindingId, reason: "revoked-vault-delete-failed" };
      this.#logger.error("credential.delete-failed", { operation: "revoke", bindingId });
      return false;
    }
  }

  #handleCommandResult(message: Extract<MobileServerMessage, { type: "command.result" }>): void {
    const pending = this.#commands.get(message.commandId);
    if (pending === undefined || pending.bindingId !== message.bindingId || pending.command !== commandName(message)) return;
    this.#commands.delete(message.commandId);
    if (message.outcome === "success") {
      if (message.result.command === "session.snapshot") {
        this.timeline.session(message.result.session.sessionId).applySnapshot(message.result.events, message.result.throughCursor);
      } else if (message.result.command === "session.subscribe") {
        const timeline = this.timeline.session(message.result.sessionId);
        for (const event of message.result.replay) {
          const outcome = timeline.apply(event);
          if (outcome.kind === "gap" || outcome.kind === "stale" || outcome.kind === "conflict") {
            this.#state = { kind: "resync-required", bindingId: message.bindingId, sessionId: event.sessionId };
            break;
          }
        }
      }
    } else if (message.error.code === "RESYNC_REQUIRED") {
      this.#state = {
        kind: "resync-required",
        bindingId: message.bindingId,
        sessionId: "unknown",
        currentCursor: message.error.currentCursor,
      };
    }
    pending.resolve(message);
  }

  #handleTimelineEvent(bindingId: string, event: TimelineEvent): void {
    const outcome = this.timeline.session(event.sessionId).apply(event);
    if (outcome.kind === "gap" || outcome.kind === "stale" || outcome.kind === "conflict") {
      this.#state = { kind: "resync-required", bindingId, sessionId: event.sessionId };
    }
  }

  #handleBridgeError(message: Extract<MobileServerMessage, { type: "bridge.error" }>): void {
    const binding = this.#activeBinding;
    if (message.code === "TOKEN_REVOKED" && binding !== null) void this.#handleRevoked(binding.bindingId);
    if (message.code === "TOKEN_EXPIRED" && binding !== null) this.#state = { kind: "token-expired", bindingId: binding.bindingId };
    if (message.code === "RESYNC_REQUIRED" && binding !== null) {
      this.#state = { kind: "resync-required", bindingId: binding.bindingId, sessionId: "unknown" };
    }
    const error = new BridgeProtocolError(message.code, `Bridge error: ${message.code}`);
    if (message.requestId === null) return;

    if (this.#negotiate?.requestId === message.requestId) {
      this.#negotiate.reject(error);
      this.#negotiate = null;
      if (binding === null) this.#state = { kind: "connection-interrupted", operation: "negotiate" };
    }
    if (this.#auth?.requestId === message.requestId) {
      this.#auth.reject(error);
      this.#auth = null;
    }
    if (this.#rotation?.requestId === message.requestId) {
      this.#rotation.reject(error);
      this.#rotation = null;
      if (binding !== null && message.code === "CREDENTIAL_DELIVERY_UNKNOWN") {
        this.#state = { kind: "credential-unknown", bindingId: binding.bindingId, reason: "rotation-delivery-unknown" };
      }
    }
    if (this.#revoke?.requestId === message.requestId) {
      this.#revoke.reject(error);
      this.#revoke = null;
    }
    if (this.#pairing?.requestId === message.requestId) {
      this.#pairing.reject(error);
      this.#pairing = null;
    }
  }

  #handleSocketInterruption(socket: WebSocketLike, code: number, source: "close" | "error"): void {
    if (this.#socket !== socket) return;
    this.#socket = null;
    this.#connectionId = null;
    const protocolCode = code === CLOSE_CODES.revoked
      ? "TOKEN_REVOKED"
      : code === CLOSE_CODES.expired
        ? "TOKEN_EXPIRED"
        : "UNAVAILABLE";
    const error = new BridgeProtocolError(protocolCode, `Bridge socket ${source} interrupted pending operations`);
    const bindingId = this.#activeBinding?.bindingId ?? null;
    this.#settleInterruptedOperations(error, source);

    if (code === CLOSE_CODES.revoked && bindingId !== null) {
      void this.#handleRevoked(bindingId);
    } else if (code === CLOSE_CODES.expired && bindingId !== null) {
      this.#state = { kind: "token-expired", bindingId };
    }
    this.#logger.warn("socket.interrupted", { source, code, state: this.#state.kind });
    if (source === "error") {
      try { socket.close(1000, "socket-error"); } catch { /* best effort */ }
    }
  }

  #settleInterruptedOperations(error: BridgeClientError, source: "close" | "error" | "reconnect" | "client-close"): void {
    const pairing = this.#pairing;
    const rotation = this.#rotation;
    const revoke = this.#revoke;
    const auth = this.#auth;
    const negotiate = this.#negotiate;
    const bindingId = this.#activeBinding?.bindingId ?? null;

    this.#negotiate = null;
    this.#auth = null;
    this.#rotation = null;
    this.#revoke = null;
    this.#pairing = null;
    negotiate?.reject(error);
    auth?.reject(error);
    rotation?.reject(error);
    revoke?.reject(error);
    pairing?.reject(error);

    for (const pending of this.#commands.values()) {
      const mutating = pending.command === "session.send-message" || pending.command === "session.cancel";
      pending.resolve({
        bindingId: pending.bindingId,
        commandId: pending.commandId,
        outcome: "error",
        completedAtMs: this.#clock.now(),
        command: pending.command,
        error: mutating
          ? { code: "DELIVERY_UNKNOWN", retryable: false, retryAfterMs: null }
          : { code: "UNAVAILABLE", retryable: true, retryAfterMs: 1_000 },
      });
    }
    this.#commands.clear();

    if (source === "client-close") return;
    if (rotation !== null || revoke !== null) {
      if (bindingId !== null) {
        this.#state = {
          kind: "credential-unknown",
          bindingId,
          reason: rotation !== null ? "rotation-interrupted" : "revocation-interrupted",
        };
      }
      return;
    }
    if (pairing !== null) {
      this.#state = { kind: "pairing-interrupted" };
      return;
    }
    if (bindingId !== null && (negotiate !== null || auth !== null || this.#state.kind === "authenticated" || this.#state.kind === "reconnecting")) {
      this.#state = { kind: "reconnecting", bindingId, attempt: 1 };
      return;
    }
    if (negotiate !== null) this.#state = { kind: "connection-interrupted", operation: "negotiate" };
  }

  #makePending<T>(requestId: string): PendingRequest<T> & { readonly promise: Promise<T> } {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { requestId, resolve, reject, promise };
  }

  #makePairingPending(requestId: string, pairingRequestId: string): PendingPairing & { readonly promise: Promise<StoredBinding> } {
    let resolve!: (value: StoredBinding) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<StoredBinding>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { requestId, pairingRequestId, resolve, reject, promise };
  }

  #requireBinding(allowCredentialRecovery = false): StoredBinding {
    if (this.#activeBinding === null) throw new BridgeClientError("No active binding is authenticated or installed");
    if (this.#state.kind === "credential-unknown" && !allowCredentialRecovery) {
      throw new BridgeClientError("Binding credential outcome is unknown; only explicit rotation recovery is allowed");
    }
    return this.#activeBinding;
  }
}
