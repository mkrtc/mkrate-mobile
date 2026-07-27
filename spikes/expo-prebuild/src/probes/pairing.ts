import {
  SECURITY_LIMITS,
  parseManualCode,
  parseQrPairingPayload,
  type QrPairingPayload,
} from '@mkrate/relay-protocol';

export function validateManualPairingCode(value: string): string {
  return parseManualCode(value);
}

export function validateQrPairingInput(serialized: string, nowMs: number): QrPairingPayload {
  const payload = parseQrPairingPayload(serialized);
  if (payload.expiresAtMs <= nowMs) throw new Error('Pairing QR has expired');
  if (payload.expiresAtMs - nowMs > SECURITY_LIMITS.pairingTicketTtlMs) {
    throw new Error('Pairing QR expiry exceeds canonical ticket lifetime');
  }
  return payload;
}
