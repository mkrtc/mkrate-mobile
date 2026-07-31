import { describe, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { resolve } from "node:path";

async function runNodeProbe(): Promise<{ readonly code: number | null; readonly stdout: string; readonly stderr: string }> {
  const probe = resolve(import.meta.dir, "support/node-wss-probe.ts");
  const child = spawn("node", ["--import", "tsx", probe], {
    cwd: resolve(import.meta.dir, ".."),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
  const code = await new Promise<number | null>((resolveExit) => child.once("exit", resolveExit));
  return { code, stdout, stderr };
}

describe("Wave D test-only Node WSS adapter", () => {
  test("verifies explicit CA/hostname, disables compression, bounds payloads, and durably withholds rotation ack", async () => {
    const result = await runNodeProbe();
    expect(result).toEqual({ code: 0, stdout: "", stderr: "" });
  }, 20_000);
});
