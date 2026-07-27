import { BYTE_LENGTHS, decodeBase64Url } from '@mkrate/relay-protocol';

export type WakeHint = Readonly<{
  version: 1;
  wakeNonce: string;
}>;

export function parseWakeHint(input: unknown): WakeHint {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Wake hint must be an object');
  const record = input as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.length !== 2 || keys[0] !== 'version' || keys[1] !== 'wakeNonce') throw new Error('Wake hint contains authority or payload fields');
  if (record.version !== 1 || typeof record.wakeNonce !== 'string') throw new Error('Wake hint is malformed');
  decodeBase64Url(record.wakeNonce, BYTE_LENGTHS.opaqueId);
  return Object.freeze({ version: 1, wakeNonce: record.wakeNonce });
}
