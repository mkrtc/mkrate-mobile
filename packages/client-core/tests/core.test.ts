import { describe, expect, test } from "bun:test";
import { BRIDGE_CONFORMANCE_INPUTS } from "@mkrate/bridge-protocol/fixtures";
import { CLOSE_CODES, COMMAND_CAPABILITIES, type MobileClientMessage } from "@mkrate/bridge-protocol";
import {
  BridgeClientCore,
  ClientCoreError,
  type BindingScope,
  type BridgeClientCoreOptions,
} from "../src/index.js";
import {
  FakeScheduler,
  FakeTransportFactory,
  RecordingLogger,
  SequenceIds,
  TestReplica,
  TestVault,
  flush,
  gate,
  testId,
} from "./support/fakes.js";

interface Harness {
  readonly core: BridgeClientCore;
  readonly transport: FakeTransportFactory;
  readonly vault: TestVault;
  readonly replica: TestReplica;
  readonly scheduler: FakeScheduler;
  readonly logger: RecordingLogger;
  readonly scope: BindingScope;
}

function createHarness(overrides: Partial<BridgeClientCoreOptions> = {}): Harness {
  const transport = new FakeTransportFactory();
  const vault = new TestVault();
  const replica = new TestReplica();
  const scheduler = new FakeScheduler();
  const logger = new RecordingLogger();
  const scope: BindingScope = {
    origin: "wss://bridge.example.test",
    deploymentId: BRIDGE_CONFORMANCE_INPUTS.deploymentId,
    instanceId: BRIDGE_CONFORMANCE_INPUTS.instanceId,
    bindingId: BRIDGE_CONFORMANCE_INPUTS.bindingId,
    deviceId: BRIDGE_CONFORMANCE_INPUTS.deviceId,
  };
  const core = new BridgeClientCore({
    transportFactory: transport,
    vault,
    replica,
    scheduler,
    ids: new SequenceIds(),
    logger,
    operationDeadlineMs: 100,
    connectDeadlineMs: 100,
    reconnectDelaysMs: [5, 10],
    ...overrides,
  });
  return { core, transport, vault, replica, scheduler, logger, scope };
}

function sent<T extends MobileClientMessage["type"]>(harness: Harness, type: T): Extract<MobileClientMessage, { type: T }> {
  const message = [...harness.transport.current.sent].reverse().find((candidate) => candidate.type === type);
  if (message === undefined) throw new Error(`No ${type} frame was sent`);
  return message as Extract<MobileClientMessage, { type: T }>;
}

async function negotiate(harness: Harness): Promise<void> {
  const pending = harness.core.connect(harness.scope.origin, harness.scope.deploymentId);
  await flush();
  const request = sent(harness, "deployment.negotiate");
  harness.transport.current.server({
    type: "deployment.accepted",
    endpoint: "mobile",
    deploymentId: harness.scope.deploymentId,
    protocolVersion: 1,
    capabilities: [...COMMAND_CAPABILITIES],
    serverTimeMs: harness.scheduler.now(),
    requestId: request.requestId,
    version: 1,
  });
  await harness.core.settled();
  await pending;
}

async function authenticate(harness: Harness): Promise<void> {
  harness.vault.seed(harness.scope, BRIDGE_CONFORMANCE_INPUTS.bindingToken, COMMAND_CAPABILITIES, harness.scheduler.now() + 100_000);
  await negotiate(harness);
  const pending = harness.core.authenticate(harness.scope);
  await flush();
  const request = sent(harness, "mobile.auth");
  harness.transport.current.server({
    type: "mobile.authenticated",
    deploymentId: harness.scope.deploymentId,
    instanceId: harness.scope.instanceId,
    bindingId: harness.scope.bindingId,
    connectionId: BRIDGE_CONFORMANCE_INPUTS.connectionId,
    tokenExpiresAtMs: harness.scheduler.now() + 100_000,
    grantedCapabilities: [...COMMAND_CAPABILITIES],
    requestId: request.requestId,
    version: 1,
  });
  await harness.core.settled();
  await pending;
}

function sessionDescriptor(sessionId: string) {
  return { sessionId, workspaceId: null, title: "Test session", status: "running" as const, updatedAtMs: 10 };
}

function event(sessionId: string, cursor: string, seed: number) {
  return {
    eventId: testId(seed),
    sessionId,
    cursor,
    occurredAtMs: 10 + seed,
    payload: { kind: "assistant.message" as const, text: `event-${seed}`, state: "complete" as const },
  };
}

describe("deployment negotiation serialization", () => {
  test("serializes the exact strict SemVer clientVersion in deployment.negotiate", async () => {
    const harness = createHarness({ clientVersion: "1.0.0-wave-d-e2e" });
    const pending = harness.core.connect(harness.scope.origin, harness.scope.deploymentId);
    await flush();
    const request = sent(harness, "deployment.negotiate");
    const raw = JSON.parse(harness.transport.current.rawSent[0] ?? "null") as Record<string, unknown>;
    expect(raw).toMatchObject({
      type: "deployment.negotiate",
      endpoint: "mobile",
      clientVersion: "1.0.0-wave-d-e2e",
      requestId: request.requestId,
      version: 1,
    });
    harness.transport.current.server({
      type: "deployment.accepted",
      endpoint: "mobile",
      deploymentId: harness.scope.deploymentId,
      protocolVersion: 1,
      capabilities: [...COMMAND_CAPABILITIES],
      serverTimeMs: harness.scheduler.now(),
      requestId: request.requestId,
      version: 1,
    });
    await harness.core.settled();
    await pending;
  });
});

describe("authenticated tuple and correlation gates", () => {
  test("fails closed when snapshot and resync-marker transactions both fail", async () => {
    const harness = createHarness();
    await authenticate(harness);
    harness.replica.failSnapshot = true;
    harness.replica.failMark = true;
    const sessionId = "session-storage-failure";
    const snapshot = harness.core.sendCommand({ command: "session.snapshot", sessionId }).catch((error: unknown) => error);
    const request = sent(harness, "command.request");
    harness.transport.current.server({
      type: "command.result",
      bindingId: harness.scope.bindingId,
      commandId: request.commandId,
      outcome: "success",
      completedAtMs: 29,
      result: { command: "session.snapshot", session: sessionDescriptor(sessionId), events: [event(sessionId, "1", 195)], throughCursor: "1", truncatedBefore: false },
      version: 1,
    });
    await harness.core.settled();
    expect(await snapshot).toBeInstanceOf(ClientCoreError);
    expect(harness.core.state.phase).toBe("resync-required");
    expect(harness.logger.entries.some(({ record }) => record.event === "replica.resync-required" && record.reason === "storage-failure")).toBe(true);
  });

  test("rejects tuple substitution and duplicate IDs without orphaning the original command", async () => {
    const harness = createHarness();
    await authenticate(harness);
    const commandId = testId(180);
    const idempotencyKey = testId(181);
    const first = harness.core.sendCommand({ command: "session.list", workspaceId: null }, { commandId, idempotencyKey });
    expect(() => harness.core.sendCommand({ command: "session.list", workspaceId: null }, { commandId, idempotencyKey: testId(182) })).toThrow(ClientCoreError);

    harness.transport.current.server({
      type: "command.result",
      bindingId: testId(190),
      commandId,
      outcome: "success",
      completedAtMs: 20,
      result: { command: "session.list", sessions: [] },
      version: 1,
    });
    await harness.core.settled();
    let settled = false;
    void first.then(() => { settled = true; });
    await flush();
    expect(settled).toBe(false);

    harness.transport.current.server({
      type: "command.result",
      bindingId: harness.scope.bindingId,
      commandId,
      outcome: "success",
      completedAtMs: 21,
      result: { command: "session.list", sessions: [] },
      version: 1,
    });
    await harness.core.settled();
    expect((await first).outcome).toBe("success");
    expect(harness.logger.entries.some(({ record }) => record.event === "frame.rejected" && record.reason === "tuple")).toBe(true);
  });

  test("correlates subscription route and makes resync terminal until a durable replacement snapshot", async () => {
    const harness = createHarness();
    await authenticate(harness);
    const sessionId = "session-resync";

    const snapshot = harness.core.sendCommand({ command: "session.snapshot", sessionId });
    const snapshotRequest = sent(harness, "command.request");
    harness.transport.current.server({
      type: "command.result",
      bindingId: harness.scope.bindingId,
      commandId: snapshotRequest.commandId,
      outcome: "success",
      completedAtMs: 30,
      result: { command: "session.snapshot", session: sessionDescriptor(sessionId), events: [event(sessionId, "1", 200)], throughCursor: "1", truncatedBefore: false },
      version: 1,
    });
    await harness.core.settled();
    await snapshot;

    const subscribe = harness.core.sendCommand({ command: "session.subscribe", sessionId, afterCursor: "1" });
    const subscribeRequest = sent(harness, "command.request");
    const subscriptionId = testId(210);
    harness.transport.current.server({
      type: "command.result",
      bindingId: harness.scope.bindingId,
      commandId: subscribeRequest.commandId,
      outcome: "success",
      completedAtMs: 31,
      result: { command: "session.subscribe", sessionId, afterCursor: "1", subscriptionId, replay: [], throughCursor: "1" },
      version: 1,
    });
    await harness.core.settled();
    await subscribe;

    harness.transport.current.server({
      type: "timeline.event",
      bindingId: harness.scope.bindingId,
      subscriptionId,
      event: event(sessionId, "3", 211),
      version: 1,
    });
    await harness.core.settled();
    expect(harness.core.state.phase).toBe("resync-required");
    expect(() => harness.core.sendCommand({ command: "session.list", workspaceId: null })).toThrow("Only a replacement snapshot");

    await negotiate(harness);
    const reauth = harness.core.authenticate(harness.scope);
    await flush();
    const reauthRequest = sent(harness, "mobile.auth");
    harness.transport.current.server({
      type: "mobile.authenticated",
      deploymentId: harness.scope.deploymentId,
      instanceId: harness.scope.instanceId,
      bindingId: harness.scope.bindingId,
      connectionId: testId(213),
      tokenExpiresAtMs: harness.scheduler.now() + 100_000,
      grantedCapabilities: [...COMMAND_CAPABILITIES],
      requestId: reauthRequest.requestId,
      version: 1,
    });
    await harness.core.settled();
    await reauth;
    expect(harness.core.state.phase).toBe("resync-required");

    const replacement = harness.core.sendCommand({ command: "session.snapshot", sessionId });
    const replacementRequest = sent(harness, "command.request");
    harness.transport.current.server({
      type: "command.result",
      bindingId: harness.scope.bindingId,
      commandId: replacementRequest.commandId,
      outcome: "success",
      completedAtMs: 32,
      result: { command: "session.snapshot", session: sessionDescriptor(sessionId), events: [event(sessionId, "3", 212)], throughCursor: "3", truncatedBefore: true },
      version: 1,
    });
    await harness.core.settled();
    await replacement;
    expect(harness.core.state.phase).toBe("authenticated");
  });
});

describe("vault race fencing and durable credential outcomes", () => {
  test("fences delayed vault reads and credential leases after operation deadlines", async () => {
    const authHarness = createHarness();
    authHarness.vault.seed(authHarness.scope, BRIDGE_CONFORMANCE_INPUTS.bindingToken, COMMAND_CAPABILITIES, authHarness.scheduler.now() + 100_000);
    await negotiate(authHarness);
    const readGate = gate();
    authHarness.vault.readGate = readGate;
    const authentication = authHarness.core.authenticate(authHarness.scope).catch((error: unknown) => error);
    authHarness.scheduler.advance(101);
    expect(await authentication).toBeInstanceOf(ClientCoreError);
    readGate.release();
    await flush();
    expect(authHarness.transport.current.sent.some((message) => message.type === "mobile.auth")).toBe(false);
    expect(authHarness.core.state.phase).toBe("connected");

    const rotateHarness = createHarness();
    await authenticate(rotateHarness);
    const credentialGate = gate();
    rotateHarness.vault.credentialGate = credentialGate;
    const rotation = rotateHarness.core.rotateToken().catch((error: unknown) => error);
    rotateHarness.scheduler.advance(101);
    expect(await rotation).toBeInstanceOf(ClientCoreError);
    credentialGate.release();
    await flush();
    expect(rotateHarness.transport.current.sent.some((message) => message.type === "mobile.token.rotate")).toBe(false);
    expect(rotateHarness.core.state.phase).toBe("credential-unknown");
  });

  test("treats a revoked authentication response as durable tuple cleanup, not generic auth failure", async () => {
    const harness = createHarness();
    harness.vault.seed(harness.scope, BRIDGE_CONFORMANCE_INPUTS.bindingToken, COMMAND_CAPABILITIES, harness.scheduler.now() + 100_000);
    await negotiate(harness);
    const authentication = harness.core.authenticate(harness.scope).catch((error: unknown) => error);
    await flush();
    const request = sent(harness, "mobile.auth");
    harness.transport.current.server({
      type: "bridge.error",
      requestId: request.requestId,
      code: "TOKEN_REVOKED",
      retryable: false,
      retryAfterMs: null,
      version: 1,
    });
    await harness.core.settled();
    expect(await authentication).toBeInstanceOf(ClientCoreError);
    expect(harness.core.state.phase).toBe("revoked");
    expect(await harness.vault.readMetadata(harness.scope)).toBeNull();
    expect(harness.replica.clears).toBe(1);
  });

  test("does not auto-reconnect through an interrupted credential mutation", async () => {
    const harness = createHarness();
    await authenticate(harness);
    const rotation = harness.core.rotateToken().catch((error: unknown) => error);
    await flush();
    harness.transport.current.serverClose(1006);
    await harness.core.settled();
    expect(await rotation).toBeInstanceOf(ClientCoreError);
    expect(harness.core.state.phase).toBe("credential-unknown");
    harness.scheduler.advance(1_000);
    await flush();
    expect(harness.transport.opens).toHaveLength(1);
  });

  test("persists rotation before ack and fences a superseded async vault continuation", async () => {
    const harness = createHarness();
    await authenticate(harness);
    const installGate = gate();
    harness.vault.installGate = installGate;
    const rotation = harness.core.rotateToken();
    await flush();
    expect(() => harness.core.revoke()).toThrow("credential mutation is in flight");
    await expect(harness.core.connect(harness.scope.origin, harness.scope.deploymentId)).rejects.toThrow("credential mutation is in flight");
    const request = sent(harness, "mobile.token.rotate");
    harness.transport.current.server({
      type: "mobile.token.rotated",
      deploymentId: harness.scope.deploymentId,
      instanceId: harness.scope.instanceId,
      bindingId: harness.scope.bindingId,
      bindingToken: BRIDGE_CONFORMANCE_INPUTS.rotatedBindingToken,
      tokenExpiresAtMs: harness.scheduler.now() + 200_000,
      previousTokenGraceEndsAtMs: harness.scheduler.now() + 10_000,
      requestId: request.requestId,
      version: 1,
    });
    await flush();
    expect(harness.transport.current.sent.some((message) => message.type === "mobile.token.rotate-ack")).toBe(false);

    const rejection = rotation.catch((error: unknown) => error);
    harness.core.close();
    installGate.release();
    await harness.core.settled();
    expect(await rejection).toBeInstanceOf(ClientCoreError);
    expect(harness.transport.current.sent.some((message) => message.type === "mobile.token.rotate-ack")).toBe(false);
    expect(harness.core.state.phase).toBe("closed");
  });

  test("settles every in-flight command when explicit revoke becomes terminal", async () => {
    const harness = createHarness();
    await authenticate(harness);
    const readOnly = harness.core.sendCommand({ command: "session.list", workspaceId: null });
    const mutating = harness.core.sendCommand({ command: "session.send-message", sessionId: "session-revoke", text: "hello" });
    const revoke = harness.core.revoke();
    await flush();
    const request = sent(harness, "mobile.revoke");
    harness.transport.current.server({
      type: "mobile.revoked",
      deploymentId: harness.scope.deploymentId,
      instanceId: harness.scope.instanceId,
      bindingId: harness.scope.bindingId,
      revokedAtMs: harness.scheduler.now(),
      requestId: request.requestId,
      version: 1,
    });
    await harness.core.settled();
    await revoke;
    expect(await readOnly).toMatchObject({ outcome: "error", error: { code: "NOT_AUTHORIZED", retryable: false } });
    expect(await mutating).toMatchObject({ outcome: "error", error: { code: "DELIVERY_UNKNOWN", retryable: false } });
    expect(harness.core.state.phase).toBe("revoked");
  });

  test("acknowledges rotation and revocation to callers only after durable local commits", async () => {
    const harness = createHarness();
    await authenticate(harness);
    const rotateGate = gate();
    harness.vault.installGate = rotateGate;
    let rotationSettled = false;
    const rotation = harness.core.rotateToken().then((value) => { rotationSettled = true; return value; });
    await flush();
    const rotateRequest = sent(harness, "mobile.token.rotate");
    harness.transport.current.server({
      type: "mobile.token.rotated",
      deploymentId: harness.scope.deploymentId,
      instanceId: harness.scope.instanceId,
      bindingId: harness.scope.bindingId,
      bindingToken: BRIDGE_CONFORMANCE_INPUTS.rotatedBindingToken,
      tokenExpiresAtMs: harness.scheduler.now() + 200_000,
      previousTokenGraceEndsAtMs: harness.scheduler.now() + 10_000,
      requestId: rotateRequest.requestId,
      version: 1,
    });
    await flush();
    expect(rotationSettled).toBe(false);
    expect(harness.transport.current.sent.some((message) => message.type === "mobile.token.rotate-ack")).toBe(false);
    rotateGate.release();
    await harness.core.settled();
    await rotation;
    expect(harness.transport.current.sent.some((message) => message.type === "mobile.token.rotate-ack")).toBe(true);

    const deleteGate = gate();
    const clearGate = gate();
    harness.vault.deleteGate = deleteGate;
    harness.replica.clearGate = clearGate;
    let revokeSettled = false;
    const revoke = harness.core.revoke().then((value) => { revokeSettled = true; return value; });
    await flush();
    const revokeRequest = sent(harness, "mobile.revoke");
    harness.transport.current.server({
      type: "mobile.revoked",
      deploymentId: harness.scope.deploymentId,
      instanceId: harness.scope.instanceId,
      bindingId: harness.scope.bindingId,
      revokedAtMs: harness.scheduler.now(),
      requestId: revokeRequest.requestId,
      version: 1,
    });
    await flush();
    expect(revokeSettled).toBe(false);
    deleteGate.release();
    await flush();
    expect(revokeSettled).toBe(false);
    clearGate.release();
    await harness.core.settled();
    await revoke;
    expect(harness.core.state.phase).toBe("revoked");
  });
});

describe("deadlines and bounded reconnect", () => {
  test("blocks new operations once the locally tracked token lifetime expires", async () => {
    const harness = createHarness();
    await authenticate(harness);
    harness.scheduler.advance(100_001);
    expect(() => harness.core.sendCommand({ command: "session.list", workspaceId: null })).toThrow("expired before the operation began");
    expect(harness.core.state.phase).toBe("token-expired");
  });

  test("treats protocol/policy close codes as terminal and does not reconnect", async () => {
    const harness = createHarness();
    await authenticate(harness);
    harness.transport.current.serverClose(CLOSE_CODES.protocolError);
    await harness.core.settled();
    expect(harness.core.state.phase).toBe("credential-unknown");
    harness.scheduler.advance(1_000);
    await flush();
    expect(harness.transport.opens).toHaveLength(1);
    expect(harness.logger.entries.some(({ record }) => record.event === "connection.closed" && record.closeClass === "terminal")).toBe(true);
  });

  test("settles synchronous send failures without orphaning command or auth operations", async () => {
    const harness = createHarness();
    await authenticate(harness);
    harness.transport.current.failSend = true;
    const command = await harness.core.sendCommand({ command: "session.send-message", sessionId: "session-send-fail", text: "hello" });
    expect(command).toMatchObject({ outcome: "error", error: { code: "DELIVERY_UNKNOWN", retryable: false } });

    const authHarness = createHarness();
    authHarness.vault.seed(authHarness.scope, BRIDGE_CONFORMANCE_INPUTS.bindingToken, COMMAND_CAPABILITIES, authHarness.scheduler.now() + 100_000);
    await negotiate(authHarness);
    authHarness.transport.current.failSend = true;
    await expect(authHarness.core.authenticate(authHarness.scope)).rejects.toThrow("planned send failure");
    expect(authHarness.core.state.phase).toBe("connected");
  });

  test("settles command deadlines conservatively and exhausts bounded reconnect attempts", async () => {
    const harness = createHarness();
    await authenticate(harness);
    const mutating = harness.core.sendCommand({ command: "session.send-message", sessionId: "session-1", text: "hello" });
    harness.scheduler.advance(101);
    expect(await mutating).toMatchObject({ outcome: "error", command: "session.send-message", error: { code: "DELIVERY_UNKNOWN", retryable: false } });

    harness.transport.failuresRemaining = 2;
    harness.transport.current.serverClose(1006);
    await harness.core.settled();
    expect(harness.core.state.phase).toBe("reconnecting");
    harness.scheduler.advance(5);
    await flush();
    harness.scheduler.advance(10);
    await flush();
    expect(harness.logger.entries.some(({ record }) => record.event === "reconnect.exhausted" && record.attempts === 2)).toBe(true);
    expect(harness.transport.opens).toHaveLength(3);
  });
});

describe("pairing tuple correlation", () => {
  test("installs only an approval matching request, deployment, instance, device, and connection epoch", async () => {
    const harness = createHarness();
    await negotiate(harness);
    const pairing = harness.core.pair({
      lookup: {
        method: "qr",
        deploymentId: harness.scope.deploymentId,
        instanceId: harness.scope.instanceId,
        pairingSessionId: BRIDGE_CONFORMANCE_INPUTS.pairingSessionId,
        pairingSecret: BRIDGE_CONFORMANCE_INPUTS.pairingSecret,
      },
      deviceId: harness.scope.deviceId,
      deviceName: "Test phone",
    });
    const request = sent(harness, "pairing.request");
    harness.transport.current.server({
      type: "pairing.approved",
      recipient: "mobile",
      pairingRequestId: request.pairingRequestId,
      deploymentId: harness.scope.deploymentId,
      instanceId: testId(240),
      bindingId: harness.scope.bindingId,
      bindingToken: BRIDGE_CONFORMANCE_INPUTS.bindingToken,
      tokenExpiresAtMs: harness.scheduler.now() + 100_000,
      grantedCapabilities: [...COMMAND_CAPABILITIES],
      committedAtMs: harness.scheduler.now(),
      requestId: request.requestId,
      version: 1,
    });
    await harness.core.settled();
    expect(harness.vault.installs).toBe(0);

    harness.transport.current.server({
      type: "pairing.approved",
      recipient: "mobile",
      pairingRequestId: request.pairingRequestId,
      deploymentId: harness.scope.deploymentId,
      instanceId: harness.scope.instanceId,
      bindingId: harness.scope.bindingId,
      bindingToken: BRIDGE_CONFORMANCE_INPUTS.bindingToken,
      tokenExpiresAtMs: harness.scheduler.now() + 100_000,
      grantedCapabilities: [...COMMAND_CAPABILITIES],
      committedAtMs: harness.scheduler.now(),
      requestId: request.requestId,
      version: 1,
    });
    await harness.core.settled();
    expect((await pairing).bindingId).toBe(harness.scope.bindingId);
  });
});
