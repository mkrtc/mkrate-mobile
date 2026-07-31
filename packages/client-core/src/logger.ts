export type LogLevel = "info" | "warn" | "error";

export type ClientLogRecord =
  | { readonly event: "connection.opened"; readonly connectionEpoch: number }
  | { readonly event: "connection.closed"; readonly connectionEpoch: number; readonly closeClass: "transient" | "expired" | "revoked" | "terminal" }
  | { readonly event: "operation.started"; readonly operation: OperationName; readonly operationEpoch: number; readonly connectionEpoch: number }
  | { readonly event: "operation.settled"; readonly operation: OperationName; readonly operationEpoch: number; readonly outcome: "success" | "rejected" | "deadline" | "superseded" }
  | { readonly event: "frame.rejected"; readonly frameType: FrameType; readonly reason: RejectionReason; readonly connectionEpoch: number }
  | { readonly event: "replica.resync-required"; readonly sessionId: string; readonly reason: ResyncReason }
  | { readonly event: "credential.mutation"; readonly operation: "install" | "rotate" | "delete"; readonly outcome: "committed" | "failed" | "superseded" }
  | { readonly event: "reconnect.scheduled"; readonly attempt: number; readonly delayMs: number }
  | { readonly event: "reconnect.exhausted"; readonly attempts: number };

export type OperationName = "negotiate" | "pair" | "authenticate" | "rotate" | "revoke" | "command" | "snapshot" | "subscribe";
export type FrameType = "deployment.accepted" | "pairing.approved" | "pairing.rejected" | "mobile.authenticated" | "mobile.token.rotated" | "mobile.revoked" | "presence.changed" | "command.result" | "timeline.event" | "session.subscription.closed" | "bridge.error" | "unknown" | "internal";
export type RejectionReason = "parse" | "uncorrelated" | "tuple" | "epoch" | "state" | "duplicate-id" | "route";
export type ResyncReason = "gap" | "stale" | "event-conflict" | "cursor-conflict" | "route-conflict" | "server-required" | "storage-failure" | "subscription-closed";

export interface ClientLogger {
  write(level: LogLevel, record: ClientLogRecord): void;
}

export const silentLogger: ClientLogger = Object.freeze({
  write(_level: LogLevel, _record: ClientLogRecord): void {},
});

/** Runtime assertion for adapters that cross an untyped logging boundary. */
export function assertClientLogRecord(value: unknown): asserts value is ClientLogRecord {
  if (typeof value !== "object" || value === null || !("event" in value) || typeof value.event !== "string") {
    throw new Error("Logger accepts only closed client metadata records");
  }
  const allowedKeys: Readonly<Record<ClientLogRecord["event"], readonly string[]>> = {
    "connection.opened": ["event", "connectionEpoch"],
    "connection.closed": ["event", "connectionEpoch", "closeClass"],
    "operation.started": ["event", "operation", "operationEpoch", "connectionEpoch"],
    "operation.settled": ["event", "operation", "operationEpoch", "outcome"],
    "frame.rejected": ["event", "frameType", "reason", "connectionEpoch"],
    "replica.resync-required": ["event", "sessionId", "reason"],
    "credential.mutation": ["event", "operation", "outcome"],
    "reconnect.scheduled": ["event", "attempt", "delayMs"],
    "reconnect.exhausted": ["event", "attempts"],
  };
  const keys = Object.keys(value);
  const event = value.event as ClientLogRecord["event"];
  const allowed = allowedKeys[event];
  if (allowed === undefined || keys.some((key) => !allowed.includes(key))) {
    throw new Error("Logger record contains a non-metadata or unknown field");
  }
  const record = value as Record<string, unknown>;
  const finiteNumber = (field: string) => typeof record[field] === "number" && Number.isFinite(record[field]);
  const stringIn = (field: string, values: readonly string[]) => typeof record[field] === "string" && values.includes(record[field]);
  const operationNames: readonly OperationName[] = ["negotiate", "pair", "authenticate", "rotate", "revoke", "command", "snapshot", "subscribe"];
  const frameTypes: readonly FrameType[] = ["deployment.accepted", "pairing.approved", "pairing.rejected", "mobile.authenticated", "mobile.token.rotated", "mobile.revoked", "presence.changed", "command.result", "timeline.event", "session.subscription.closed", "bridge.error", "unknown", "internal"];
  let valid = false;
  switch (event) {
    case "connection.opened":
      valid = finiteNumber("connectionEpoch");
      break;
    case "connection.closed":
      valid = finiteNumber("connectionEpoch") && stringIn("closeClass", ["transient", "expired", "revoked", "terminal"]);
      break;
    case "operation.started":
      valid = stringIn("operation", operationNames) && finiteNumber("operationEpoch") && finiteNumber("connectionEpoch");
      break;
    case "operation.settled":
      valid = stringIn("operation", operationNames) && finiteNumber("operationEpoch") && stringIn("outcome", ["success", "rejected", "deadline", "superseded"]);
      break;
    case "frame.rejected":
      valid = stringIn("frameType", frameTypes) && stringIn("reason", ["parse", "uncorrelated", "tuple", "epoch", "state", "duplicate-id", "route"]) && finiteNumber("connectionEpoch");
      break;
    case "replica.resync-required":
      valid = typeof record.sessionId === "string" && record.sessionId.length >= 1 && record.sessionId.length <= 128 && stringIn("reason", ["gap", "stale", "event-conflict", "cursor-conflict", "route-conflict", "server-required", "storage-failure", "subscription-closed"]);
      break;
    case "credential.mutation":
      valid = stringIn("operation", ["install", "rotate", "delete"]) && stringIn("outcome", ["committed", "failed", "superseded"]);
      break;
    case "reconnect.scheduled":
      valid = finiteNumber("attempt") && finiteNumber("delayMs");
      break;
    case "reconnect.exhausted":
      valid = finiteNumber("attempts");
      break;
  }
  if (!valid) throw new Error("Logger record values do not match the closed metadata schema");
}

export class ClosedMetadataLogger implements ClientLogger {
  readonly #sink: (level: LogLevel, record: ClientLogRecord) => void;

  constructor(sink: (level: LogLevel, record: ClientLogRecord) => void) {
    this.#sink = sink;
  }

  write(level: LogLevel, record: ClientLogRecord): void {
    assertClientLogRecord(record);
    this.#sink(level, Object.freeze({ ...record }));
  }
}
