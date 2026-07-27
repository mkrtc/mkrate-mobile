import { describe, expect, test } from 'bun:test';
import {
  SECURITY_LIMITS,
  serializeQrPairingPayload,
  type QrPairingPayload,
} from '@mkrate/relay-protocol';
import vectors from '@mkrate/relay-protocol/conformance/vectors.json';
import { evaluateQrScan } from './qrScannerState';

const fixture = vectors.classes['08-qr-and-manual-pairing'].input;

function canonicalQr(expiresAtMs: number): string {
  const payload: QrPairingPayload = {
    ...fixture,
    version: 1,
    expiresAtMs,
  };
  return serializeQrPairingPayload(payload);
}

describe('QR scanner redacted outcomes', () => {
  test('accepts a short-lived canonical QR without returning its payload', () => {
    const nowMs = 1_800_000_000_000;
    const outcome = evaluateQrScan(canonicalQr(nowMs + 30_000), nowMs);

    expect(outcome).toEqual({ kind: 'valid', expiresAtMs: nowMs + 30_000 });
    expect(JSON.stringify(outcome)).not.toContain(fixture.qrSecret);
    expect(JSON.stringify(outcome)).not.toContain(fixture.pairingSessionId);
  });

  test('returns one generic outcome for malformed, expired, and overlong TTL inputs', () => {
    const nowMs = 1_800_000_000_000;
    const invalid = { kind: 'invalid' } as const;

    expect(evaluateQrScan('https://example.com/not-mkrate', nowMs)).toEqual(invalid);
    expect(evaluateQrScan(canonicalQr(nowMs), nowMs)).toEqual(invalid);
    expect(
      evaluateQrScan(canonicalQr(nowMs + SECURITY_LIMITS.pairingTicketTtlMs + 1), nowMs),
    ).toEqual(invalid);
  });
});
