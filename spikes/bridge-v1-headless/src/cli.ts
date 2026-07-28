#!/usr/bin/env bun
import { BufferLogger, MobileBridgeClient } from "./client.js";
import { MemoryCredentialVault } from "./vault.js";

function usage(): never {
  console.error(`Usage:
  bun run src/cli.ts pair-qr --bridge <wss://host> [--allow-insecure-loopback]
      Reads the QR payload from stdin. The QR secret is never accepted in argv or URL.
  bun run src/cli.ts pair-manual --bridge <wss://host> --deployment-id <id> --instance-id <id> [--allow-insecure-loopback]
      Reads the manual code from stdin. Manual codes are never accepted in argv or URL.
  bun run src/cli.ts negotiate --bridge <wss://host> [--allow-insecure-loopback]

This headless driver intentionally uses an in-memory vault only. It prints no raw tokens/codes.`);
  process.exit(2);
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

async function stdin(): Promise<string> {
  return (await new Response(Bun.stdin.stream()).text()).trim();
}

const command = process.argv[2];
if (command === undefined) usage();
const bridgeUrl = arg("--bridge");
if (bridgeUrl === undefined) usage();
if (bridgeUrl.includes("?") || bridgeUrl.includes("#") || /token|code|secret/i.test(bridgeUrl)) {
  throw new Error("Bridge URL must not contain query/fragment material or token/code/secret-looking fields");
}

const logger = new BufferLogger();
const client = new MobileBridgeClient({
  bridgeUrl,
  allowInsecureLoopback: process.argv.includes("--allow-insecure-loopback"),
  vault: new MemoryCredentialVault(),
  logger,
});

try {
  if (command === "negotiate") {
    const accepted = await client.connect();
    console.log(JSON.stringify({ state: client.state, deploymentId: accepted.deploymentId, capabilities: accepted.capabilities }, null, 2));
  } else if (command === "pair-qr") {
    const binding = await client.pairWithQr(await stdin(), { deviceName: "Headless test driver" });
    console.log(
      JSON.stringify(
        {
          state: client.state,
          binding: {
            deploymentId: binding.deploymentId,
            instanceId: binding.instanceId,
            bindingId: binding.bindingId,
            tokenExpiresAtMs: binding.tokenExpiresAtMs,
            grantedCapabilities: binding.grantedCapabilities,
          },
        },
        null,
        2,
      ),
    );
  } else if (command === "pair-manual") {
    const deploymentId = arg("--deployment-id");
    const instanceId = arg("--instance-id");
    if (deploymentId === undefined || instanceId === undefined) usage();
    const binding = await client.pairWithManual({
      deploymentId,
      instanceId,
      manualCode: await stdin(),
      deviceName: "Headless test driver",
    });
    console.log(
      JSON.stringify(
        {
          state: client.state,
          binding: {
            deploymentId: binding.deploymentId,
            instanceId: binding.instanceId,
            bindingId: binding.bindingId,
            tokenExpiresAtMs: binding.tokenExpiresAtMs,
            grantedCapabilities: binding.grantedCapabilities,
          },
        },
        null,
        2,
      ),
    );
  } else {
    usage();
  }
} finally {
  client.close();
}
