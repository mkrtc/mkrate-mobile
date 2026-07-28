import { BYTE_LENGTHS, encodeBase64Url } from "@mkrate/bridge-protocol";

/**
 * Generates a canonical base64url opaque ID of the given decoded byte length,
 * matching the package's `canonicalBase64UrlSchema` encoding so generated IDs
 * (requestId, commandId, pairingRequestId, idempotencyKey, deviceId, ...)
 * validate against the protocol schemas without any local re-encoding logic.
 */
function randomOpaqueId(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return encodeBase64Url(bytes);
}

export function genOpaqueId(): string {
  return randomOpaqueId(BYTE_LENGTHS.opaqueId);
}

export const genRequestId = genOpaqueId;
export const genCommandId = genOpaqueId;
export const genPairingRequestId = genOpaqueId;
export const genIdempotencyKey = genOpaqueId;
export const genDeviceId = genOpaqueId;
