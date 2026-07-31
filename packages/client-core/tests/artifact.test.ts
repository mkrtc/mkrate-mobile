import { describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

describe("protocol artifact byte binding", () => {
  test("verifies the installed package, tarball, canonical sums, fixtures, and runtime parsers", () => {
    const result = Bun.spawnSync([process.execPath, "run", "scripts/verify-artifact.ts"], { cwd: fileURLToPath(new URL("..", import.meta.url)) });
    expect(result.exitCode).toBe(0);
    const report = JSON.parse(new TextDecoder().decode(result.stdout)) as { ok: boolean; fixtureClasses: number; installedFiles: number };
    expect(report.ok).toBe(true);
    expect(report.fixtureClasses).toBe(10);
    expect(report.installedFiles).toBeGreaterThan(10);
  });
});
