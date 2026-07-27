import { validateQrPairingInput } from '../probes/pairing';

export type QrScanOutcome =
  | Readonly<{ kind: 'scanning' }>
  | Readonly<{ kind: 'invalid' }>
  | Readonly<{ kind: 'valid'; expiresAtMs: number }>;

export function evaluateQrScan(data: string, nowMs: number): QrScanOutcome {
  try {
    const payload = validateQrPairingInput(data, nowMs);
    return { kind: 'valid', expiresAtMs: payload.expiresAtMs };
  } catch {
    return { kind: 'invalid' };
  }
}
