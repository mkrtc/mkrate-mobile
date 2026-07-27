import { describe, expect, test } from 'bun:test';
import { evaluateManualCode, formatManualCodeDraft } from './manualCodeState';

describe('manual pairing code redacted outcomes', () => {
  test('formats common typing and paste drafts without deciding validity', () => {
    expect(formatManualCodeDraft('abcd')).toBe('ABCD');
    expect(formatManualCodeDraft('abcd2')).toBe('ABCD-2');
    expect(formatManualCodeDraft('abcd2345')).toBe('ABCD-2345');
    expect(formatManualCodeDraft('ab cd-23 45')).toBe('ABCD-2345');
    expect(formatManualCodeDraft('abci2345')).toBe('ABCI-2345');
    expect(evaluateManualCode(formatManualCodeDraft('abcd2345'))).toEqual({ kind: 'valid' });
    expect(evaluateManualCode(formatManualCodeDraft('abci2345'))).toEqual({ kind: 'invalid' });
  });

  test('accepts canonical input through the relay parser without returning the code', () => {
    const input = 'abcd-2345';
    const outcome = evaluateManualCode(input);

    expect(outcome).toEqual({ kind: 'valid' });
    expect(JSON.stringify(outcome)).not.toContain(input);
    expect(JSON.stringify(outcome)).not.toContain('ABCD-2345');
  });

  test('returns one generic outcome for all malformed inputs', () => {
    const invalid = { kind: 'invalid' } as const;

    expect(evaluateManualCode('ABCI-2345')).toEqual(invalid);
    expect(evaluateManualCode('ABCD2345')).toEqual(invalid);
    expect(evaluateManualCode('not-a-code'.repeat(20))).toEqual(invalid);
  });
});
