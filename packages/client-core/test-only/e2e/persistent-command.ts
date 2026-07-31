import {
  commandIdSchema,
  commandPayloadSchema,
  idempotencyKeySchema,
  opaqueIdSchema,
  type CommandPayload,
} from "@mkrate/bridge-protocol";
import { atomicWritePrivateJson, readJsonFile } from "./files.js";

interface ReconciliationDocument {
  readonly version: 1;
  readonly commandId: string;
  readonly idempotencyKey: string;
  readonly input: CommandPayload;
  readonly lastSendProcessInstanceId: string;
}

export interface ReconciledCommand {
  readonly commandId: string;
  readonly idempotencyKey: string;
  readonly input: CommandPayload;
}

export type ReconciliationMode = "fresh" | "begin" | "same" | "conflict";

export class CommandReconciliationError extends Error {
  readonly code: "INVALID_STATE" | "IDEMPOTENCY_CONFLICT";

  constructor(code: "INVALID_STATE" | "IDEMPOTENCY_CONFLICT") {
    super(code);
    this.name = "CommandReconciliationError";
    this.code = code;
  }
}

function parseDocument(value: unknown): ReconciliationDocument {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("COMMAND_RECONCILIATION_CORRUPT");
  const source = value as Record<string, unknown>;
  const keys = Object.keys(source).sort();
  const expected = ["commandId", "idempotencyKey", "input", "lastSendProcessInstanceId", "version"].sort();
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index]) || source.version !== 1) {
    throw new Error("COMMAND_RECONCILIATION_CORRUPT");
  }
  const input = commandPayloadSchema.parse(source.input);
  if (input.command !== "session.send-message") throw new Error("COMMAND_RECONCILIATION_CORRUPT");
  return {
    version: 1,
    commandId: commandIdSchema.parse(source.commandId),
    idempotencyKey: idempotencyKeySchema.parse(source.idempotencyKey),
    input,
    lastSendProcessInstanceId: opaqueIdSchema.parse(source.lastSendProcessInstanceId),
  };
}

function sameInput(left: CommandPayload, right: CommandPayload): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * TEST-ONLY durable logical command journal.
 *
 * The journal intentionally contains command correlation identifiers and the
 * application command input in a coordinator-owned 0600 state file. None of
 * those values are exposed by the closed NDJSON result protocol. This is not
 * a production database, encrypted storage, or native lifecycle claim.
 */
export class TestOnlyPersistentCommandReconciliation {
  readonly #path: string;
  readonly #processInstanceId: string;

  constructor(path: string, processInstanceId: string) {
    this.#path = path;
    this.#processInstanceId = opaqueIdSchema.parse(processInstanceId);
  }

  begin(input: CommandPayload, commandId: string, idempotencyKey: string): ReconciledCommand {
    if (this.#readOrNull() !== null) throw new CommandReconciliationError("INVALID_STATE");
    const parsedInput = this.#sendMessageInput(input);
    const document: ReconciliationDocument = {
      version: 1,
      commandId: commandIdSchema.parse(commandId),
      idempotencyKey: idempotencyKeySchema.parse(idempotencyKey),
      input: parsedInput,
      lastSendProcessInstanceId: this.#processInstanceId,
    };
    atomicWritePrivateJson(this.#path, document);
    return this.#command(document, parsedInput);
  }

  same(input: CommandPayload): ReconciledCommand {
    const document = this.#requireDocument();
    const parsedInput = this.#sendMessageInput(input);
    if (!sameInput(document.input, parsedInput)) throw new CommandReconciliationError("IDEMPOTENCY_CONFLICT");
    if (document.lastSendProcessInstanceId === this.#processInstanceId) {
      throw new CommandReconciliationError("INVALID_STATE");
    }
    const advanced = { ...document, lastSendProcessInstanceId: this.#processInstanceId };
    // Commit the process-use fence before the retry can reach the Bridge.
    atomicWritePrivateJson(this.#path, advanced);
    return this.#command(advanced, advanced.input);
  }

  conflict(input: CommandPayload): ReconciledCommand {
    const document = this.#requireDocument();
    const parsedInput = this.#sendMessageInput(input);
    if (sameInput(document.input, parsedInput)) throw new CommandReconciliationError("INVALID_STATE");
    if (document.lastSendProcessInstanceId === this.#processInstanceId) {
      throw new CommandReconciliationError("INVALID_STATE");
    }
    const advanced = { ...document, lastSendProcessInstanceId: this.#processInstanceId };
    // A changed-input conflict probe also reuses protocol IDs and therefore
    // requires a fresh physical client-core lifetime.
    atomicWritePrivateJson(this.#path, advanced);
    return this.#command(advanced, parsedInput);
  }

  #sendMessageInput(input: CommandPayload): Extract<CommandPayload, { command: "session.send-message" }> {
    const parsed = commandPayloadSchema.parse(input);
    if (parsed.command !== "session.send-message") throw new CommandReconciliationError("INVALID_STATE");
    return parsed;
  }

  #command(document: ReconciliationDocument, input: CommandPayload): ReconciledCommand {
    return Object.freeze({
      commandId: document.commandId,
      idempotencyKey: document.idempotencyKey,
      input: Object.freeze({ ...input }),
    });
  }

  #readOrNull(): ReconciliationDocument | null {
    try {
      return parseDocument(readJsonFile(this.#path));
    } catch (error) {
      if (error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  #requireDocument(): ReconciliationDocument {
    const document = this.#readOrNull();
    if (document === null) throw new CommandReconciliationError("INVALID_STATE");
    return document;
  }
}
