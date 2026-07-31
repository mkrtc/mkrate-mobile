import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, mkdirSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BindingScope, SnapshotMutation } from "../src/index.js";
import { resolvePathRef, writePrivateFixture, type ControlRoots } from "../test-only/e2e/files.js";
import { TestOnlyPersistentCommandReconciliation } from "../test-only/e2e/persistent-command.js";
import { TestOnlyPersistentReplica } from "../test-only/e2e/persistent-replica.js";
import { TestOnlyPersistentVault } from "../test-only/e2e/persistent-vault.js";

const temporaryRoots: string[] = [];

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function root(): string {
  const path = mkdtempSync(join(tmpdir(), "mkrate-mobile-e2e-"));
  chmodSync(path, 0o700);
  temporaryRoots.push(path);
  return path;
}

function roots(): ControlRoots {
  const base = root();
  const result = {
    control: join(base, "control"),
    secrets: join(base, "secrets"),
    state: join(base, "state"),
  };
  for (const path of Object.values(result)) mkdirSync(path, { mode: 0o700 });
  return result;
}

function id(seed: number): string {
  return Buffer.from(Uint8Array.from({ length: 16 }, (_value, index) => (seed + index) & 0xff)).toString("base64url");
}

const scope: BindingScope = {
  origin: "wss://bridge.localhost:8443",
  deploymentId: id(1),
  instanceId: id(2),
  bindingId: id(3),
  deviceId: id(4),
};

function snapshot(events = 1): SnapshotMutation {
  return {
    scope,
    session: { sessionId: "session-primary", workspaceId: "workspace-primary", title: "Primary", status: "running", updatedAtMs: 10 },
    events: Array.from({ length: events }, (_value, index) => ({
      eventId: id(20 + index),
      sessionId: "session-primary",
      cursor: String(index + 1),
      occurredAtMs: 100 + index,
      payload: { kind: "session.status" as const, state: "running" as const },
    })),
    throughCursor: String(events),
    truncatedBefore: false,
  };
}

describe("Wave D test-only persistent storage", () => {
  test("vault preserves current/previous generations across process-style reload and deletes both", async () => {
    const { secrets } = roots();
    const path = join(secrets, "vault.json");
    const first = new TestOnlyPersistentVault(path);
    const initial = await first.install(scope, {
      bindingToken: "token-generation-one",
      tokenExpiresAtMs: Date.now() + 60_000,
      grantedCapabilities: ["session.list", "session.snapshot"],
    }, null);
    await expect(first.install(scope, {
      bindingToken: "wrong-cas",
      tokenExpiresAtMs: Date.now() + 60_000,
      grantedCapabilities: [],
    }, "not-the-revision")).rejects.toThrow("VAULT_COMPARE_AND_SWAP");
    const rotated = await first.install(scope, {
      bindingToken: "token-generation-two",
      tokenExpiresAtMs: Date.now() + 120_000,
      grantedCapabilities: ["session.list", "session.snapshot"],
    }, initial.vaultRevision);

    const reloaded = new TestOnlyPersistentVault(path);
    expect(reloaded.counts()).toEqual({ bindings: 1, previousGenerations: 1 });
    expect((await reloaded.readGenerationMetadata(scope, "current"))?.vaultRevision).toBe(rotated.vaultRevision);
    expect((await reloaded.readGenerationMetadata(scope, "previous"))?.vaultRevision).toBe(initial.vaultRevision);
    await reloaded.withGenerationCredential(scope, "previous", async (token) => expect(token).toBe("token-generation-one"));
    await reloaded.delete(scope, rotated.vaultRevision);
    expect(new TestOnlyPersistentVault(path).counts()).toEqual({ bindings: 0, previousGenerations: 0 });
  });

  test("command reconciliation persists IDs and input, and fences every same-ID retry by physical process", () => {
    const { state } = roots();
    const path = join(state, "command-reconciliation.json");
    const original = { command: "session.send-message" as const, sessionId: "session-primary", text: "first input" };
    const equivalentWithDifferentKeyOrder = { text: "first input", sessionId: "session-primary", command: "session.send-message" as const };
    const changed = { ...original, text: "changed input" };
    const commandId = id(60);
    const idempotencyKey = id(61);

    const firstProcess = new TestOnlyPersistentCommandReconciliation(path, id(62));
    expect(firstProcess.begin(original, commandId, idempotencyKey)).toEqual({ commandId, idempotencyKey, input: original });
    expect(() => firstProcess.same(original)).toThrow("INVALID_STATE");
    expect(statSync(path).mode & 0o777).toBe(0o600);

    const restartedProcess = new TestOnlyPersistentCommandReconciliation(path, id(63));
    expect(restartedProcess.same(equivalentWithDifferentKeyOrder)).toEqual({ commandId, idempotencyKey, input: original });
    expect(() => restartedProcess.conflict(changed)).toThrow("INVALID_STATE");

    const conflictProbeProcess = new TestOnlyPersistentCommandReconciliation(path, id(64));
    expect(conflictProbeProcess.conflict(changed)).toEqual({ commandId, idempotencyKey, input: changed });
    expect(() => conflictProbeProcess.same(changed)).toThrow("IDEMPOTENCY_CONFLICT");
  });

  test("replica keeps resync sticky across reload until one atomic replacement", async () => {
    const { state } = roots();
    const path = join(state, "replica.json");
    const first = new TestOnlyPersistentReplica(path);
    await first.replaceSnapshot(snapshot());
    await first.markResyncRequired(scope, "session-primary", "cursor-conflict");

    const reloaded = new TestOnlyPersistentReplica(path);
    expect(reloaded.status(scope, "session-primary")).toMatchObject({ eventCount: 1, throughCursor: "1", resyncRequired: true });
    expect(await reloaded.append({ scope, sessionId: "session-primary", expectedAfterCursor: "1", events: [] })).toEqual({ kind: "conflict", reason: "cursor-conflict" });
    await reloaded.replaceSnapshot(snapshot(2));
    expect(new TestOnlyPersistentReplica(path).status(scope, "session-primary")).toMatchObject({ eventCount: 2, throughCursor: "2", resyncRequired: false });
    await reloaded.clearBinding(scope);
    expect(new TestOnlyPersistentReplica(path).status(scope, "session-primary").eventCount).toBe(0);
  });

  test("PathRefs reject traversal, symlinks, and weak file permissions", () => {
    const controlRoots = roots();
    writePrivateFixture(join(controlRoots.control, "ca.pem"), "test-ca");
    expect(resolvePathRef(controlRoots, { area: "control", path: "ca.pem" })).toBe(join(controlRoots.control, "ca.pem"));
    expect(() => resolvePathRef(controlRoots, { area: "control", path: "../secrets/vault.json" })).toThrow("INVALID_PATH_REF");
    symlinkSync(join(controlRoots.control, "ca.pem"), join(controlRoots.control, "ca-link.pem"));
    expect(() => resolvePathRef(controlRoots, { area: "control", path: "ca-link.pem" })).toThrow("PATH_REF_SYMLINK");
    chmodSync(join(controlRoots.control, "ca.pem"), 0o644);
    expect(() => resolvePathRef(controlRoots, { area: "control", path: "ca.pem" })).toThrow("CONTROL_FILE_PERMISSIONS");
  });
});
