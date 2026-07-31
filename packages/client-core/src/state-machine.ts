import type { AuthenticatedTuple, BindingScope } from "./model.js";

export type ClientPhase =
  | "idle"
  | "connecting"
  | "negotiating"
  | "connected"
  | "pairing"
  | "credential-installed"
  | "authenticating"
  | "authenticated"
  | "reconnecting"
  | "resync-required"
  | "credential-unknown"
  | "token-expired"
  | "deployment-mismatch"
  | "revoked"
  | "closed";

export interface ClientState {
  readonly phase: ClientPhase;
  readonly connectionEpoch: number;
  readonly lifecycleEpoch: number;
  readonly deploymentId: string | null;
  readonly scope: BindingScope | null;
  readonly authenticated: AuthenticatedTuple | null;
  readonly reason: string | null;
}

export const initialClientState: ClientState = Object.freeze({
  phase: "idle",
  connectionEpoch: 0,
  lifecycleEpoch: 0,
  deploymentId: null,
  scope: null,
  authenticated: null,
  reason: null,
});

export type ClientStateEvent =
  | { readonly type: "connect"; readonly connectionEpoch: number }
  | { readonly type: "socket-open"; readonly connectionEpoch: number }
  | { readonly type: "connection-failed"; readonly reason: string }
  | { readonly type: "connection-lost"; readonly reason: string }
  | { readonly type: "negotiated"; readonly connectionEpoch: number; readonly deploymentId: string }
  | { readonly type: "negotiate-failed"; readonly reason: string }
  | { readonly type: "pair-start"; readonly connectionEpoch: number }
  | { readonly type: "pair-failed"; readonly reason: string }
  | { readonly type: "credential-installed"; readonly connectionEpoch: number; readonly scope: BindingScope }
  | { readonly type: "auth-start"; readonly connectionEpoch: number; readonly scope: BindingScope }
  | { readonly type: "auth-failed"; readonly reason: string }
  | { readonly type: "authenticated"; readonly connectionEpoch: number; readonly tuple: AuthenticatedTuple }
  | { readonly type: "reconnect"; readonly connectionEpoch: number; readonly scope: BindingScope }
  | { readonly type: "resync-required"; readonly reason: string }
  | { readonly type: "resync-cleared" }
  | { readonly type: "credential-unknown"; readonly reason: string }
  | { readonly type: "token-expired"; readonly reason: string }
  | { readonly type: "deployment-mismatch"; readonly reason: string }
  | { readonly type: "revoked"; readonly reason: string }
  | { readonly type: "close"; readonly reason: string };

const allowed: Readonly<Record<ClientStateEvent["type"], readonly ClientPhase[]>> = {
  connect: ["idle", "connected", "credential-installed", "authenticated", "reconnecting", "resync-required", "credential-unknown"],
  "socket-open": ["connecting", "reconnecting"],
  "connection-failed": ["connecting", "reconnecting"],
  "connection-lost": ["negotiating", "connected", "pairing", "credential-installed", "authenticating", "authenticated", "resync-required"],
  negotiated: ["negotiating"],
  "negotiate-failed": ["negotiating"],
  "pair-start": ["connected"],
  "pair-failed": ["pairing"],
  "credential-installed": ["pairing"],
  "auth-start": ["connected", "credential-installed"],
  "auth-failed": ["authenticating"],
  authenticated: ["authenticating"],
  reconnect: ["idle", "connecting", "negotiating", "connected", "pairing", "credential-installed", "authenticating", "authenticated", "reconnecting", "resync-required"],
  "resync-required": ["authenticated", "resync-required"],
  "resync-cleared": ["resync-required"],
  "credential-unknown": ["pairing", "authenticating", "authenticated", "credential-installed", "reconnecting", "resync-required", "credential-unknown"],
  "token-expired": ["authenticating", "authenticated", "reconnecting", "resync-required"],
  "deployment-mismatch": ["negotiating", "connected", "authenticating", "reconnecting"],
  revoked: ["authenticating", "authenticated", "reconnecting", "resync-required", "credential-unknown"],
  close: ["idle", "connecting", "negotiating", "connected", "pairing", "credential-installed", "authenticating", "authenticated", "reconnecting", "resync-required", "credential-unknown", "token-expired", "deployment-mismatch", "revoked"],
};

function freezeState(value: ClientState): ClientState {
  const scope = value.scope === null ? null : Object.freeze({ ...value.scope });
  const authenticated = value.authenticated === null
    ? null
    : Object.freeze({
        ...value.authenticated,
        scope: scope ?? Object.freeze({ ...value.authenticated.scope }),
        grantedCapabilities: Object.freeze([...value.authenticated.grantedCapabilities]),
      });
  return Object.freeze({ ...value, scope, authenticated });
}

function assertConnectionEpoch(state: ClientState, event: ClientStateEvent): void {
  if (event.type === "connect" || event.type === "reconnect") {
    if (event.connectionEpoch <= state.connectionEpoch) throw new Error("Connection epoch must increase");
    return;
  }
  if ("connectionEpoch" in event && event.connectionEpoch !== state.connectionEpoch) {
    throw new Error("Stale connection epoch transition rejected");
  }
}

export function reduceClientState(state: ClientState, event: ClientStateEvent): ClientState {
  if (!allowed[event.type].includes(state.phase)) {
    throw new Error(`Illegal client transition: ${state.phase} -> ${event.type}`);
  }
  assertConnectionEpoch(state, event);
  const lifecycleEpoch = state.lifecycleEpoch + 1;
  switch (event.type) {
    case "connect":
      return freezeState({ ...state, phase: "connecting", connectionEpoch: event.connectionEpoch, lifecycleEpoch, deploymentId: null, authenticated: null, reason: null });
    case "socket-open":
      return freezeState({ ...state, phase: "negotiating", lifecycleEpoch, reason: null });
    case "connection-failed":
    case "connection-lost":
      return freezeState({ ...state, phase: "idle", lifecycleEpoch, deploymentId: null, authenticated: null, reason: event.reason });
    case "negotiated":
      return freezeState({ ...state, phase: "connected", lifecycleEpoch, deploymentId: event.deploymentId, reason: null });
    case "negotiate-failed":
      return freezeState({ ...state, phase: "idle", lifecycleEpoch, deploymentId: null, authenticated: null, reason: event.reason });
    case "pair-start":
      return freezeState({ ...state, phase: "pairing", lifecycleEpoch, reason: null });
    case "pair-failed":
      return freezeState({ ...state, phase: "connected", lifecycleEpoch, reason: event.reason });
    case "credential-installed":
      return freezeState({ ...state, phase: "credential-installed", lifecycleEpoch, scope: event.scope, reason: null });
    case "auth-start":
      return freezeState({ ...state, phase: "authenticating", lifecycleEpoch, scope: event.scope, authenticated: null, reason: null });
    case "auth-failed":
      return freezeState({ ...state, phase: "connected", lifecycleEpoch, authenticated: null, reason: event.reason });
    case "authenticated":
      return freezeState({ ...state, phase: "authenticated", lifecycleEpoch, scope: event.tuple.scope, authenticated: event.tuple, reason: null });
    case "reconnect":
      return freezeState({ ...state, phase: "reconnecting", connectionEpoch: event.connectionEpoch, lifecycleEpoch, deploymentId: null, scope: event.scope, authenticated: null, reason: null });
    case "resync-required":
      return freezeState({ ...state, phase: "resync-required", lifecycleEpoch, authenticated: state.authenticated, reason: event.reason });
    case "resync-cleared":
      return freezeState({ ...state, phase: "authenticated", lifecycleEpoch, reason: null });
    case "credential-unknown":
      return freezeState({ ...state, phase: "credential-unknown", lifecycleEpoch, authenticated: null, reason: event.reason });
    case "token-expired":
      return freezeState({ ...state, phase: "token-expired", lifecycleEpoch, authenticated: null, reason: event.reason });
    case "deployment-mismatch":
      return freezeState({ ...state, phase: "deployment-mismatch", lifecycleEpoch, authenticated: null, reason: event.reason });
    case "revoked":
      return freezeState({ ...state, phase: "revoked", lifecycleEpoch, authenticated: null, reason: event.reason });
    case "close":
      return freezeState({ ...state, phase: "closed", lifecycleEpoch, deploymentId: null, authenticated: null, reason: event.reason });
  }
}
