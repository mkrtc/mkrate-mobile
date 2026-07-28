import { describe, expect, test } from "bun:test";
import {
  BRIDGE_PROTOCOL_VERSION,
  COMMAND_CAPABILITIES,
  CLOSE_CODES,
  encodeBase64Url,
  serializePairingQrPayload,
  type CommandPayload,
  type MobileClientMessage,
  type MobileServerMessage,
  type TimelineEvent,
} from "@mkrate/bridge-protocol";
import { BRIDGE_CONFORMANCE_INPUTS as F } from "@mkrate/bridge-protocol/fixtures";
import { assertBridgeUrlProfile } from "../src/bridgeUrl.js";
import { BufferLogger, MobileBridgeClient } from "../src/client.js";
import { AmbiguousSendError, CapabilityDeniedError } from "../src/errors.js";
import { deterministicIds, FakeBridgeServer, flushMicrotasks, ManualClock } from "../src/testing/fakeTransport.js";
import { MemoryCredentialVault, type CredentialVault, type StoredBinding } from "../src/vault.js";

const now = 1_800_000_000_000;
const bridgeUrl = "wss://bridge.example.test";
const caps = COMMAND_CAPABILITIES;

function opaque(n: number): string {
  const bytes = new Uint8Array(16);
  const view = new DataView(bytes.buffer);
  view.setUint32(12, n, false);
  return encodeBase64Url(bytes);
}

function token(n: number): string {
  const bytes = new Uint8Array(32);
  const view = new DataView(bytes.buffer);
  view.setUint32(28, n, false);
  return encodeBase64Url(bytes);
}

function event(n: number, payload: TimelineEvent["payload"]): TimelineEvent {
  return { eventId: opaque(10_000 + n), sessionId: opaque(900), cursor: String(n), occurredAtMs: now + n, payload };
}

function acceptedFor(requestId: string, deploymentId = F.deploymentId): Extract<MobileServerMessage, { type: "deployment.accepted" }> {
  return {
    type: "deployment.accepted",
    endpoint: "mobile",
    deploymentId,
    protocolVersion: BRIDGE_PROTOCOL_VERSION,
    capabilities: [...caps],
    serverTimeMs: now,
    requestId,
    version: BRIDGE_PROTOCOL_VERSION,
  };
}

function approvedFor(
  request: Extract<MobileClientMessage, { type: "pairing.request" }>,
  overrides: Partial<Extract<MobileServerMessage, { type: "pairing.approved" }>> = {},
): Extract<MobileServerMessage, { type: "pairing.approved" }> {
  return {
    type: "pairing.approved",
    recipient: "mobile",
    pairingRequestId: request.pairingRequestId,
    deploymentId: F.deploymentId,
    instanceId: F.instanceId,
    bindingId: F.bindingId,
    bindingToken: F.bindingToken,
    tokenExpiresAtMs: now + 60_000,
    grantedCapabilities: [...caps],
    committedAtMs: now,
    requestId: request.requestId,
    version: BRIDGE_PROTOCOL_VERSION,
    ...overrides,
  };
}

function authenticatedFor(
  request: Extract<MobileClientMessage, { type: "mobile.auth" }>,
  grantedCapabilities: readonly (typeof caps)[number][] = caps,
): Extract<MobileServerMessage, { type: "mobile.authenticated" }> {
  return {
    type: "mobile.authenticated",
    deploymentId: request.deploymentId,
    instanceId: request.instanceId,
    bindingId: request.bindingId,
    connectionId: F.connectionId,
    tokenExpiresAtMs: now + 60_000,
    grantedCapabilities: [...grantedCapabilities],
    requestId: request.requestId,
    version: BRIDGE_PROTOCOL_VERSION,
  };
}

function commandSuccess(
  request: Extract<MobileClientMessage, { type: "command.request" }>,
  result: Extract<CommandPayload, { command: typeof request.payload.command }> extends never ? never : unknown,
): Extract<MobileServerMessage, { type: "command.result" }> {
  return {
    type: "command.result",
    bindingId: request.bindingId,
    commandId: request.commandId,
    outcome: "success",
    completedAtMs: now + 1,
    result: result as never,
    version: BRIDGE_PROTOCOL_VERSION,
  };
}

async function buildClient(binding?: StoredBinding): Promise<{
  client: MobileBridgeClient;
  server: FakeBridgeServer;
  vault: MemoryCredentialVault;
  logger: BufferLogger;
  clock: ManualClock;
}> {
  const server = new FakeBridgeServer();
  const vault = new MemoryCredentialVault();
  if (binding !== undefined) await vault.put(binding);
  const logger = new BufferLogger([F.bindingToken, F.rotatedBindingToken, F.pairingSecret]);
  const clock = new ManualClock(now);
  const client = new MobileBridgeClient({
    bridgeUrl,
    allowInsecureLoopback: false,
    vault,
    webSocketFactory: server.factory(),
    clock,
    logger,
    ids: deterministicIds(),
  });
  return { client, server, vault, logger, clock };
}

async function connectAndAccept(client: MobileBridgeClient, server: FakeBridgeServer, expected = F.deploymentId): Promise<void> {
  const promise = client.connect(expected);
  await flushMicrotasks();
  const negotiate = server.lastClientMessage("deployment.negotiate") as Extract<MobileClientMessage, { type: "deployment.negotiate" }>;
  server.send(acceptedFor(negotiate.requestId, expected));
  await promise;
}

async function authenticateClient(
  client: MobileBridgeClient,
  server: FakeBridgeServer,
  binding: StoredBinding,
  grantedCapabilities: readonly (typeof caps)[number][] = caps,
): Promise<void> {
  await connectAndAccept(client, server, binding.deploymentId);
  const authPromise = client.authenticate(binding);
  const auth = server.lastClientMessage("mobile.auth") as Extract<MobileClientMessage, { type: "mobile.auth" }>;
  expect(auth.bindingToken).toBe(binding.bindingToken);
  server.send(authenticatedFor(auth, grantedCapabilities));
  await authPromise;
}

function storedBinding(overrides: Partial<StoredBinding> = {}): StoredBinding {
  return {
    deploymentId: F.deploymentId,
    instanceId: F.instanceId,
    bindingId: F.bindingId,
    bindingToken: F.bindingToken,
    tokenExpiresAtMs: now + 60_000,
    grantedCapabilities: [...caps],
    ...overrides,
  };
}

describe("Bridge URL profile", () => {
  test("requires wss except explicit exact loopback ws test mode", () => {
    expect(assertBridgeUrlProfile("wss://bridge.example.test", { allowInsecureLoopback: false }).protocol).toBe("wss:");
    expect(() => assertBridgeUrlProfile("ws://bridge.example.test", { allowInsecureLoopback: true })).toThrow("loopback");
    expect(() => assertBridgeUrlProfile("ws://127.0.0.1:8787", { allowInsecureLoopback: false })).toThrow("opt-in");
    expect(assertBridgeUrlProfile("ws://127.0.0.1:8787", { allowInsecureLoopback: true }).protocol).toBe("ws:");
    expect(() => assertBridgeUrlProfile("wss://token@example.test", { allowInsecureLoopback: false })).toThrow("credentials");
    expect(() => assertBridgeUrlProfile("wss://bridge.example.test?token=x", { allowInsecureLoopback: false })).toThrow("query");
  });
});

describe("pairing and auth state machine", () => {
  test("QR pairing waits for correlated desktop approval and stores Bridge-issued token only in vault", async () => {
    const { client, server, vault, logger } = await buildClient();
    const qrPayload = serializePairingQrPayload({
      version: BRIDGE_PROTOCOL_VERSION,
      bridgeUrl,
      deploymentId: F.deploymentId,
      instanceId: F.instanceId,
      pairingSessionId: F.pairingSessionId,
      pairingSecret: F.pairingSecret,
      expiresAtMs: now + 10_000,
    });

    const pair = client.pairWithQr(qrPayload, { deviceName: "Sarkis phone", deviceId: F.deviceId });
    await flushMicrotasks();
    const negotiate = server.lastClientMessage("deployment.negotiate") as Extract<MobileClientMessage, { type: "deployment.negotiate" }>;
    expect(negotiate.endpoint).toBe("mobile");
    server.send(acceptedFor(negotiate.requestId));
    await flushMicrotasks();

    const request = server.lastClientMessage("pairing.request") as Extract<MobileClientMessage, { type: "pairing.request" }>;
    expect(client.state.kind).toBe("pending-approval");
    expect(request.lookup).toEqual({
      method: "qr",
      deploymentId: F.deploymentId,
      instanceId: F.instanceId,
      pairingSessionId: F.pairingSessionId,
      pairingSecret: F.pairingSecret,
    });
    server.send(approvedFor(request, { pairingRequestId: opaque(777) }));
    await flushMicrotasks();
    expect(client.state.kind).toBe("pending-approval");

    server.send(approvedFor(request));
    const binding = await pair;
    expect(binding.bindingToken).toBe(F.bindingToken);
    expect(client.state).toEqual({ kind: "credential-received", bindingId: F.bindingId });
    expect((await vault.get(F.bindingId))?.bindingToken).toBe(F.bindingToken);
    expect(JSON.stringify(logger.entries)).not.toContain(F.bindingToken);
    expect(JSON.stringify(logger.entries)).not.toContain(F.pairingSecret);
  });

  test("manual pairing rejection and deployment mismatch are explicit states", async () => {
    const { client, server } = await buildClient();
    const pair = client.pairWithManual({
      deploymentId: F.deploymentId,
      instanceId: F.instanceId,
      manualCode: "ABCD-2345",
      deviceName: "Sarkis phone",
    });
    await flushMicrotasks();
    const negotiate = server.lastClientMessage("deployment.negotiate") as Extract<MobileClientMessage, { type: "deployment.negotiate" }>;
    server.send(acceptedFor(negotiate.requestId));
    await flushMicrotasks();
    const request = server.lastClientMessage("pairing.request") as Extract<MobileClientMessage, { type: "pairing.request" }>;
    expect(request.lookup).toEqual({ method: "manual", deploymentId: F.deploymentId, instanceId: F.instanceId, manualCode: "ABCD-2345" });
    server.send({
      type: "pairing.rejected",
      pairingRequestId: request.pairingRequestId,
      reason: "user-rejected",
      requestId: request.requestId,
      version: BRIDGE_PROTOCOL_VERSION,
    });
    await expect(pair).rejects.toThrow("Pairing request was rejected");
    expect(client.state.kind).toBe("pairing-rejected");

    const other = await buildClient();
    const connect = other.client.connect(F.deploymentId);
    await flushMicrotasks();
    const otherNegotiate = other.server.lastClientMessage("deployment.negotiate") as Extract<MobileClientMessage, { type: "deployment.negotiate" }>;
    other.server.send(acceptedFor(otherNegotiate.requestId, opaque(99)));
    await expect(connect).rejects.toThrow("Bridge deploymentId");
    expect(other.client.state.kind).toBe("deployment-mismatch");
  });

  test("vault failure after approval becomes credential-unknown, not authenticated", async () => {
    class ThrowingVault implements CredentialVault {
      async get(): Promise<StoredBinding | undefined> { return undefined; }
      async put(): Promise<void> { throw new Error("disk unavailable"); }
      async delete(): Promise<void> {}
      async list(): Promise<readonly StoredBinding[]> { return []; }
    }
    const server = new FakeBridgeServer();
    const client = new MobileBridgeClient({
      bridgeUrl,
      allowInsecureLoopback: false,
      vault: new ThrowingVault(),
      webSocketFactory: server.factory(),
      clock: new ManualClock(now),
      ids: deterministicIds(),
    });
    const pair = client.pairWithManual({ deploymentId: F.deploymentId, instanceId: F.instanceId, manualCode: "ABCD-2345", deviceName: "Phone" });
    await flushMicrotasks();
    const negotiate = server.lastClientMessage("deployment.negotiate") as Extract<MobileClientMessage, { type: "deployment.negotiate" }>;
    server.send(acceptedFor(negotiate.requestId));
    await flushMicrotasks();
    const request = server.lastClientMessage("pairing.request") as Extract<MobileClientMessage, { type: "pairing.request" }>;
    server.send(approvedFor(request));
    await expect(pair).rejects.toThrow("credential");
    expect(client.state.kind).toBe("credential-unknown");
  });

  test("terminal revoked close deletes the vault credential and settles pending commands", async () => {
    const binding = storedBinding();
    const { client, server, vault } = await buildClient(binding);
    await authenticateClient(client, server, binding);
    const pending = client.sendTextMessage(opaque(901), "may already be persisted");
    server.latestSocket.close(CLOSE_CODES.revoked, "revoked");
    const result = await pending;
    expect(result).toMatchObject({
      outcome: "error",
      command: "session.send-message",
      error: { code: "DELIVERY_UNKNOWN", retryable: false, retryAfterMs: null },
    });
    await flushMicrotasks();
    expect(client.state).toEqual({ kind: "revoked", bindingId: binding.bindingId });
    expect(await vault.get(binding.bindingId)).toBeUndefined();
    expect(() => client.listLocalWorkspaces()).toThrow("No active binding");
  });

  test("settles negotiate, pairing, auth, rotate, and revoke on socket close or error", async () => {
    const negotiating = await buildClient();
    const connect = negotiating.client.connect(F.deploymentId);
    await flushMicrotasks();
    negotiating.server.latestSocket.close(1006, "negotiation-lost");
    await expect(connect).rejects.toThrow("interrupted");
    expect(negotiating.client.state).toEqual({ kind: "connection-interrupted", operation: "negotiate" });

    const pairing = await buildClient();
    const pair = pairing.client.pairWithManual({
      deploymentId: F.deploymentId,
      instanceId: F.instanceId,
      manualCode: "ABCD-2345",
      deviceName: "Phone",
    });
    await flushMicrotasks();
    const pairNegotiate = pairing.server.lastClientMessage("deployment.negotiate") as Extract<MobileClientMessage, { type: "deployment.negotiate" }>;
    pairing.server.send(acceptedFor(pairNegotiate.requestId));
    await flushMicrotasks();
    pairing.server.latestSocket.close(1006, "pairing-lost");
    await expect(pair).rejects.toThrow("interrupted");
    expect(pairing.client.state.kind).toBe("pairing-interrupted");

    const binding = storedBinding();
    const authenticating = await buildClient(binding);
    await connectAndAccept(authenticating.client, authenticating.server);
    const auth = authenticating.client.authenticate(binding);
    authenticating.server.latestSocket.error();
    await expect(auth).rejects.toThrow("interrupted");
    expect(authenticating.client.state.kind).toBe("reconnecting");

    const rotating = await buildClient(binding);
    await authenticateClient(rotating.client, rotating.server, binding);
    const rotate = rotating.client.rotateToken();
    rotating.server.latestSocket.close(1006, "rotation-lost");
    await expect(rotate).rejects.toThrow("interrupted");
    expect(rotating.client.state).toEqual({
      kind: "credential-unknown",
      bindingId: binding.bindingId,
      reason: "rotation-interrupted",
    });

    const revoking = await buildClient(binding);
    await authenticateClient(revoking.client, revoking.server, binding);
    const revoke = revoking.client.revoke();
    revoking.server.latestSocket.close(1006, "revocation-lost");
    await expect(revoke).rejects.toThrow("interrupted");
    expect(revoking.client.state).toEqual({
      kind: "credential-unknown",
      bindingId: binding.bindingId,
      reason: "revocation-interrupted",
    });
  });

  test("rotation vault failure sends no ack and fails closed without an unhandled rejection", async () => {
    class FailRotatedPutVault implements CredentialVault {
      value: StoredBinding;
      constructor(binding: StoredBinding) { this.value = binding; }
      async get(bindingId: string): Promise<StoredBinding | undefined> { return bindingId === this.value.bindingId ? this.value : undefined; }
      async put(binding: StoredBinding): Promise<void> {
        if (binding.bindingToken === F.rotatedBindingToken) throw new Error("secure storage locked");
        this.value = binding;
      }
      async delete(): Promise<void> {}
      async list(): Promise<readonly StoredBinding[]> { return [this.value]; }
    }

    const binding = storedBinding();
    const vault = new FailRotatedPutVault(binding);
    const server = new FakeBridgeServer();
    const client = new MobileBridgeClient({
      bridgeUrl,
      allowInsecureLoopback: false,
      vault,
      webSocketFactory: server.factory(),
      clock: new ManualClock(now),
      logger: new BufferLogger([F.bindingToken, F.rotatedBindingToken]),
      ids: deterministicIds(),
    });
    await authenticateClient(client, server, binding);
    const rotate = client.rotateToken({ idempotencyKey: F.idempotencyKey });
    const request = server.lastClientMessage("mobile.token.rotate") as Extract<MobileClientMessage, { type: "mobile.token.rotate" }>;
    server.send({
      type: "mobile.token.rotated",
      deploymentId: F.deploymentId,
      instanceId: F.instanceId,
      bindingId: F.bindingId,
      bindingToken: F.rotatedBindingToken,
      tokenExpiresAtMs: now + 120_000,
      previousTokenGraceEndsAtMs: now + 5_000,
      requestId: request.requestId,
      version: BRIDGE_PROTOCOL_VERSION,
    });
    await expect(rotate).rejects.toThrow("credential state is unknown");
    expect(vault.value.bindingToken).toBe(F.bindingToken);
    expect(server.messages.some((message) => message.type === "mobile.token.rotate-ack")).toBe(false);
    expect(client.state).toEqual({
      kind: "credential-unknown",
      bindingId: F.bindingId,
      reason: "rotation-vault-write-failed",
    });
    expect(() => client.listLocalWorkspaces()).toThrow("credential outcome is unknown");
  });

  test("finite duplicate rotation outcome enters explicit recovery-only credential state", async () => {
    const binding = storedBinding();
    const { client, server } = await buildClient(binding);
    await authenticateClient(client, server, binding);
    const rotate = client.rotateToken({ idempotencyKey: F.idempotencyKey });
    const request = server.lastClientMessage("mobile.token.rotate") as Extract<MobileClientMessage, { type: "mobile.token.rotate" }>;
    server.send({
      type: "bridge.error",
      requestId: request.requestId,
      code: "CREDENTIAL_DELIVERY_UNKNOWN",
      retryable: false,
      retryAfterMs: null,
      version: BRIDGE_PROTOCOL_VERSION,
    });
    await expect(rotate).rejects.toThrow("CREDENTIAL_DELIVERY_UNKNOWN");
    expect(client.state).toEqual({
      kind: "credential-unknown",
      bindingId: F.bindingId,
      reason: "rotation-delivery-unknown",
    });
    expect(() => client.listLocalWorkspaces()).toThrow("credential outcome is unknown");
    expect(server.messages.some((message) => message.type === "mobile.token.rotate-ack")).toBe(false);
  });

  test("auth, reconnect, revocation, expiry, and rotation use Bridge-issued tokens", async () => {
    const binding = storedBinding();
    const { client, server, vault, clock } = await buildClient(binding);
    await authenticateClient(client, server, binding);
    expect(client.state.kind).toBe("authenticated");

    const rotate = client.rotateToken({ idempotencyKey: F.idempotencyKey });
    const rotateReq = server.lastClientMessage("mobile.token.rotate") as Extract<MobileClientMessage, { type: "mobile.token.rotate" }>;
    expect(rotateReq.currentToken).toBe(F.bindingToken);
    server.send({
      type: "mobile.token.rotated",
      deploymentId: F.deploymentId,
      instanceId: F.instanceId,
      bindingId: F.bindingId,
      bindingToken: F.rotatedBindingToken,
      tokenExpiresAtMs: now + 120_000,
      previousTokenGraceEndsAtMs: now + 5_000,
      requestId: rotateReq.requestId,
      version: BRIDGE_PROTOCOL_VERSION,
    });
    const rotated = await rotate;
    expect(rotated.previousTokenGraceEndsAtMs).toBe(now + 5_000);
    expect((await vault.get(F.bindingId))?.bindingToken).toBe(F.rotatedBindingToken);
    expect(server.lastClientMessage("mobile.token.rotate-ack")).toMatchObject({
      deploymentId: F.deploymentId,
      instanceId: F.instanceId,
      bindingId: F.bindingId,
      rotationRequestId: rotateReq.requestId,
    });

    const reconnect = client.reconnect({ ...binding, bindingToken: F.rotatedBindingToken, tokenExpiresAtMs: now + 120_000 });
    await flushMicrotasks();
    const negotiate = server.lastClientMessage("deployment.negotiate") as Extract<MobileClientMessage, { type: "deployment.negotiate" }>;
    server.send(acceptedFor(negotiate.requestId));
    await flushMicrotasks();
    const auth = server.lastClientMessage("mobile.auth") as Extract<MobileClientMessage, { type: "mobile.auth" }>;
    expect(auth.bindingToken).toBe(F.rotatedBindingToken);
    server.send(authenticatedFor(auth));
    await reconnect;

    server.send({ type: "bridge.error", requestId: auth.requestId, code: "TOKEN_REVOKED", retryable: false, retryAfterMs: null, version: BRIDGE_PROTOCOL_VERSION });
    await flushMicrotasks();
    expect(client.state.kind).toBe("revoked");
    expect(await vault.get(F.bindingId)).toBeUndefined();

    const expired = await buildClient(storedBinding({ tokenExpiresAtMs: now - 1 }));
    await connectAndAccept(expired.client, expired.server);
    await expect(expired.client.authenticate(storedBinding({ tokenExpiresAtMs: now - 1 }))).rejects.toThrow("expired");
    expect(expired.client.state.kind).toBe("token-expired");
    clock.advance(1);
  });
});

describe("restricted commands and ambiguous delivery", () => {
  test("sends only allowed binding-scoped command payloads with idempotency IDs", async () => {
    const binding = storedBinding();
    const { client, server } = await buildClient(binding);
    await authenticateClient(client, server, binding);
    const list = client.listLocalWorkspaces({ idempotencyKey: F.idempotencyKey, commandId: F.commandId });
    const request = server.lastClientMessage("command.request") as Extract<MobileClientMessage, { type: "command.request" }>;
    expect(request.bindingId).toBe(F.bindingId);
    expect(request.idempotencyKey).toBe(F.idempotencyKey);
    expect(request.payload).toEqual({ command: "workspace.list-local" });
    server.send(commandSuccess(request, { command: "workspace.list-local", workspaces: [{ workspaceId: opaque(500), name: "Local" }] }));
    const result = await list;
    expect(result.outcome).toBe("success");

    const canonicalResult = {
      command: "session.send-message" as const,
      accepted: true as const,
      messageId: "persisted-user-901",
      userMessageEventId: opaque(902),
      cursor: "1",
    };
    const send = client.sendTextMessage(opaque(901), "hello desktop", { idempotencyKey: F.idempotencyKey });
    const sendReq = server.lastClientMessage("command.request") as Extract<MobileClientMessage, { type: "command.request" }>;
    expect(sendReq.payload).toEqual({ command: "session.send-message", sessionId: opaque(901), text: "hello desktop" });
    server.send(commandSuccess(sendReq, canonicalResult));
    const sendResult = await send;
    expect(sendResult.outcome).toBe("success");
    if (sendResult.outcome === "success") expect(sendResult.result).toEqual(canonicalResult);

    const duplicate = client.sendTextMessage(opaque(901), "hello desktop", {
      idempotencyKey: F.idempotencyKey,
      commandId: opaque(903),
    });
    const duplicateReq = server.lastClientMessage("command.request") as Extract<MobileClientMessage, { type: "command.request" }>;
    expect(duplicateReq.idempotencyKey).toBe(sendReq.idempotencyKey);
    server.send(commandSuccess(duplicateReq, canonicalResult));
    const duplicateResult = await duplicate;
    expect(duplicateResult.outcome).toBe("success");
    if (sendResult.outcome === "success" && duplicateResult.outcome === "success") {
      expect(duplicateResult.result).toEqual(sendResult.result);
    }
  });

  test("denies ungranted capabilities and refuses blind retry after ambiguous send", async () => {
    const binding = storedBinding({ grantedCapabilities: ["session.send-message"] });
    const { client, server } = await buildClient(binding);
    await authenticateClient(client, server, binding, binding.grantedCapabilities);
    expect(() => client.listLocalWorkspaces()).toThrow(CapabilityDeniedError);

    server.latestSocket.failNextSend = true;
    const before = server.messages.length;
    await expect(client.sendTextMessage(opaque(901), "ambiguous")).rejects.toThrow(AmbiguousSendError);
    expect(server.messages.length).toBe(before + 1);
    expect(server.messages.filter((message) => message.type === "command.request").length).toBe(1);
  });

  test("socket interruption returns correlated DELIVERY_UNKNOWN only for mutating commands", async () => {
    const binding = storedBinding();
    const { client, server } = await buildClient(binding);
    await authenticateClient(client, server, binding);
    const read = client.listLocalWorkspaces({ commandId: opaque(950) });
    const mutate = client.sendTextMessage(opaque(901), "may commit", { commandId: opaque(951) });
    server.latestSocket.close(1006, "network-lost");
    await expect(read).resolves.toMatchObject({
      bindingId: binding.bindingId,
      commandId: opaque(950),
      outcome: "error",
      command: "workspace.list-local",
      error: { code: "UNAVAILABLE", retryable: true, retryAfterMs: 1_000 },
    });
    await expect(mutate).resolves.toMatchObject({
      bindingId: binding.bindingId,
      commandId: opaque(951),
      outcome: "error",
      command: "session.send-message",
      error: { code: "DELIVERY_UNKNOWN", retryable: false, retryAfterMs: null },
    });
    expect(client.state.kind).toBe("reconnecting");
  });
});

describe("timeline replica and resync", () => {
  test("snapshot replace preserves ordered user-visible events then duplicate/stale/gap trigger deterministic outcomes", async () => {
    const binding = storedBinding();
    const { client, server } = await buildClient(binding);
    await authenticateClient(client, server, binding);
    const sessionId = opaque(900);

    const snapshot = client.snapshotSession(sessionId);
    const snapshotReq = server.lastClientMessage("command.request") as Extract<MobileClientMessage, { type: "command.request" }>;
    const events = [
      event(1, { kind: "user.message", text: "hi" }),
      event(2, { kind: "progress", label: "tool", state: "started" }),
      event(3, { kind: "error", source: "provider", code: "PROVIDER_LIMIT", retryable: true, displayText: "limit" }),
      event(4, { kind: "subagent.status", subagentSessionId: opaque(901), name: "worker", state: "created" }),
      event(5, { kind: "assistant.message", text: "stopped", state: "interrupted" }),
    ];
    server.send(
      commandSuccess(snapshotReq, {
        command: "session.snapshot",
        session: { sessionId, workspaceId: null, title: "Session", status: "running", updatedAtMs: now },
        events,
        throughCursor: "5",
        truncatedBefore: false,
      }),
    );
    await snapshot;
    expect(client.timeline.session(sessionId).events().map((item) => item.payload.kind)).toEqual([
      "user.message",
      "progress",
      "error",
      "subagent.status",
      "assistant.message",
    ]);

    server.send({ type: "timeline.event", bindingId: F.bindingId, subscriptionId: F.subscriptionId, event: event(5, { kind: "assistant.message", text: "stopped", state: "interrupted" }), version: BRIDGE_PROTOCOL_VERSION });
    expect(client.state.kind).toBe("authenticated");
    server.send({ type: "timeline.event", bindingId: F.bindingId, subscriptionId: F.subscriptionId, event: event(4, { kind: "tool.status", toolName: "bash", state: "failed" }), version: BRIDGE_PROTOCOL_VERSION });
    expect(client.state.kind).toBe("resync-required");

    const fresh = await buildClient(binding);
    await authenticateClient(fresh.client, fresh.server, binding);
    const base = fresh.client.snapshotSession(sessionId);
    const baseReq = fresh.server.lastClientMessage("command.request") as Extract<MobileClientMessage, { type: "command.request" }>;
    fresh.server.send(
      commandSuccess(baseReq, {
        command: "session.snapshot",
        session: { sessionId, workspaceId: null, title: "Session", status: "running", updatedAtMs: now },
        events: [event(1, { kind: "user.message", text: "a" })],
        throughCursor: "1",
        truncatedBefore: false,
      }),
    );
    await base;
    fresh.server.send({ type: "timeline.event", bindingId: F.bindingId, subscriptionId: F.subscriptionId, event: event(3, { kind: "assistant.message", text: "gap", state: "complete" }), version: BRIDGE_PROTOCOL_VERSION });
    expect(fresh.client.state.kind).toBe("resync-required");
  });
});
