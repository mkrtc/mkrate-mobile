import type { CommandCapability } from "@mkrate/bridge-protocol";

/** Exact authority namespace for one installed mobile-to-desktop binding. */
export interface BindingScope {
  readonly origin: string;
  readonly deploymentId: string;
  readonly instanceId: string;
  readonly bindingId: string;
  readonly deviceId: string;
}

export interface BindingMetadata extends BindingScope {
  readonly tokenExpiresAtMs: number;
  readonly grantedCapabilities: readonly CommandCapability[];
  /** Platform-vault compare-and-swap revision. It is not a protocol epoch. */
  readonly vaultRevision: string;
}

export interface IssuedCredential {
  readonly bindingToken: string;
  readonly tokenExpiresAtMs: number;
  readonly grantedCapabilities: readonly CommandCapability[];
}

export function canonicalBridgeOrigin(value: string): string {
  const parsed = new URL(value);
  if (parsed.protocol !== "wss:") throw new Error("Production Bridge origins must use wss://");
  if (parsed.username !== "" || parsed.password !== "") throw new Error("Bridge origins must not contain user info");
  if (parsed.pathname !== "/" || parsed.search !== "" || parsed.hash !== "") {
    throw new Error("Bridge origin must not contain a path, query, or fragment");
  }
  return parsed.origin;
}

export function scopeKey(scope: BindingScope): string {
  const origin = canonicalBridgeOrigin(scope.origin);
  return [origin, scope.deploymentId, scope.instanceId, scope.bindingId, scope.deviceId]
    .map((part) => `${new TextEncoder().encode(part).byteLength}:${part}`)
    .join("|");
}

export function sameScope(left: BindingScope, right: BindingScope): boolean {
  return scopeKey(left) === scopeKey(right);
}

export interface AuthenticatedTuple {
  readonly scope: BindingScope;
  readonly connectionId: string;
  readonly connectionEpoch: number;
  readonly grantedCapabilities: readonly CommandCapability[];
}

export function hasCapability(tuple: AuthenticatedTuple, capability: CommandCapability): boolean {
  return tuple.grantedCapabilities.includes(capability);
}
