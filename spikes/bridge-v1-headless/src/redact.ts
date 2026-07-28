// Every logger/diagnostic surface in this package MUST route messages
// through redactForLog before they are printed, buffered, or returned from
// the CLI. Field names below are exhaustive against the pinned protocol
// package's message shapes (bindingToken, currentToken, pairingSecret,
// manualCode, enrollmentToken, instanceToken).

const SECRET_FIELD_NAMES = new Set([
  "bindingToken",
  "currentToken",
  "instanceToken",
  "enrollmentToken",
  "pairingSecret",
  "manualCode",
]);

const REDACTED = "[REDACTED]";

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactValue);
  }
  if (value !== null && typeof value === "object") {
    return redactForLog(value as Record<string, unknown>);
  }
  return value;
}

/** Deep-clones `value`, replacing every known secret field with a fixed marker. */
export function redactForLog<T extends Record<string, unknown>>(value: T): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    output[key] = SECRET_FIELD_NAMES.has(key) ? REDACTED : redactValue(child);
  }
  return output;
}

/** Belt-and-suspenders scan: fails loudly if a raw token leaks into a string. */
export function assertNoRawSecret(serialized: string, secrets: readonly string[]): void {
  for (const secret of secrets) {
    if (secret.length > 0 && serialized.includes(secret)) {
      throw new Error("Refusing to log output containing a raw secret value");
    }
  }
}
