import { afterEach, describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function controlRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "mkrate-driver-control-"));
  chmodSync(root, 0o700);
  for (const child of ["control", "secrets", "state"]) mkdirSync(join(root, child), { mode: 0o700 });
  roots.push(root);
  return root;
}

async function runDriver(root: string, lines: readonly string[]): Promise<{ stdout: string; stderr: string; code: number | null }> {
  const script = resolve(import.meta.dir, "../../../scripts/bridge-e2e.ts");
  const child = spawn(process.execPath, ["run", script, "--control-root", root], {
    cwd: resolve(import.meta.dir, ".."),
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
  child.stdin.end(`${lines.join("\n")}\n`);
  const code = await new Promise<number | null>((resolveExit) => child.once("exit", resolveExit));
  return { stdout, stderr, code };
}

describe("Wave D closed NDJSON control", () => {
  test("accepts only the frozen envelope, emits one safe response per request, and persists privately", async () => {
    const root = controlRoot();
    const canary = "TOKEN_PAYLOAD_CANARY_MUST_NOT_ESCAPE";
    writeFileSync(join(root, "state", "send.json"), `${JSON.stringify({ v: 1, text: canary })}\n`, { mode: 0o600 });
    const result = await runDriver(root, [
      JSON.stringify({ v: 1, id: "r1", op: "driver.state", args: { extra: canary } }),
      JSON.stringify({ version: 1, requestId: "r2", op: "driver.state", input: {} }),
      JSON.stringify({ v: 1, id: "r3", op: "mobile.command", args: { command: "session.send-message", session: "primary", payloadRef: { area: "state", path: "send.json" }, reconcile: "fresh" } }),
      JSON.stringify({ v: 1, id: "r4", op: "mobile.command", args: { command: "session.send-message", session: "primary", payloadRef: { area: "state", path: "send.json" }, reconcile: "unknown" } }),
      JSON.stringify({ v: 1, id: "r5", op: "driver.stop", args: {} }),
    ]);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).not.toContain(canary);
    const responses = result.stdout.trim().split("\n").map((line) => JSON.parse(line) as unknown);
    expect(responses).toEqual([
      { v: 1, id: "r1", ok: false, error: { code: "INVALID_REQUEST" } },
      { v: 1, id: "invalid", ok: false, error: { code: "INVALID_REQUEST" } },
      { v: 1, id: "r3", ok: false, error: { code: "ALIAS_UNAVAILABLE" } },
      { v: 1, id: "r4", ok: false, error: { code: "INVALID_REQUEST" } },
      { v: 1, id: "r5", ok: true, result: { state: "stopped" } },
    ]);
    expect(statSync(join(root, "state", "mobile-driver.json")).mode & 0o777).toBe(0o600);
  });
});
