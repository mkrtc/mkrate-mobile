import { validateManualPairingCode } from '../probes/pairing';

export type ManualCodeOutcome = Readonly<{ kind: 'idle' | 'invalid' | 'valid' }>;

/** Presentation-only formatter. Canonical relay parsing remains the sole validator. */
export function formatManualCodeDraft(value: string): string {
  const upper = value.toUpperCase();
  const compact = upper.replace(/[\s-]/gu, '');
  if (!/^[0-9A-Z]{0,8}$/u.test(compact)) return upper.slice(0, 64);
  if (compact.length <= 4) return compact;
  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

export function evaluateManualCode(value: string): ManualCodeOutcome {
  try {
    validateManualPairingCode(value);
    return { kind: 'valid' };
  } catch {
    return { kind: 'invalid' };
  }
}
