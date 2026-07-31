import { describe, expect, test } from "bun:test";
import { initialClientState, reduceClientState, type BindingScope } from "../src/index.js";
import { testId } from "./support/fakes.js";

const scope: BindingScope = {
  origin: "wss://bridge.example.test",
  deploymentId: testId(1),
  instanceId: testId(2),
  bindingId: testId(3),
  deviceId: testId(4),
};

describe("explicit client reducer", () => {
  test("accepts only declared transitions and rejects stale connection epochs", () => {
    const connecting = reduceClientState(initialClientState, { type: "connect", connectionEpoch: 1 });
    const negotiating = reduceClientState(connecting, { type: "socket-open", connectionEpoch: 1 });
    const connected = reduceClientState(negotiating, { type: "negotiated", connectionEpoch: 1, deploymentId: scope.deploymentId });
    const authenticating = reduceClientState(connected, { type: "auth-start", connectionEpoch: 1, scope });
    const authenticated = reduceClientState(authenticating, {
      type: "authenticated",
      connectionEpoch: 1,
      tuple: { scope, connectionId: testId(5), connectionEpoch: 1, grantedCapabilities: ["session.snapshot"] },
    });

    expect(authenticated.phase).toBe("authenticated");
    expect(Object.isFrozen(authenticated)).toBe(true);
    expect(Object.isFrozen(authenticated.scope)).toBe(true);
    expect(Object.isFrozen(authenticated.authenticated)).toBe(true);
    expect(Object.isFrozen(authenticated.authenticated?.grantedCapabilities)).toBe(true);
    expect(() => { (authenticated as { phase: string }).phase = "idle"; }).toThrow();
    expect(() => reduceClientState(authenticated, { type: "pair-start", connectionEpoch: 1 })).toThrow("Illegal client transition");
    expect(() => reduceClientState(authenticated, { type: "reconnect", connectionEpoch: 1, scope })).toThrow("Connection epoch must increase");
    expect(() => reduceClientState(authenticated, { type: "resync-required", reason: "gap" })).not.toThrow();
  });

  test("resync is terminal until the reducer receives explicit snapshot recovery", () => {
    let state = reduceClientState(initialClientState, { type: "connect", connectionEpoch: 1 });
    state = reduceClientState(state, { type: "socket-open", connectionEpoch: 1 });
    state = reduceClientState(state, { type: "negotiated", connectionEpoch: 1, deploymentId: scope.deploymentId });
    state = reduceClientState(state, { type: "auth-start", connectionEpoch: 1, scope });
    state = reduceClientState(state, { type: "authenticated", connectionEpoch: 1, tuple: { scope, connectionId: testId(6), connectionEpoch: 1, grantedCapabilities: ["session.snapshot"] } });
    state = reduceClientState(state, { type: "resync-required", reason: "gap" });

    expect(state.phase).toBe("resync-required");
    expect(() => reduceClientState(state, { type: "authenticated", connectionEpoch: 1, tuple: state.authenticated! })).toThrow();
    state = reduceClientState(state, { type: "resync-cleared" });
    expect(state.phase).toBe("authenticated");
  });
});
