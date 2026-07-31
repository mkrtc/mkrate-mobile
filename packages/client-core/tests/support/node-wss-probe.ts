import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server as HttpsServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SECURITY_LIMITS, serializeBridgeMessage } from "@mkrate/bridge-protocol";
import type { WebSocketServer } from "ws";
import type { BridgeTransportObserver } from "../../src/index.js";
import { TestOnlyNodeWssFactory } from "../../test-only/e2e/node-wss.js";
import { NodeWebSocketServer } from "../../test-only/e2e/ws-package.js";

interface RunningServer {
  readonly https: HttpsServer;
  readonly wss: WebSocketServer;
  readonly origin: string;
}

function assert(value: unknown): asserts value {
  if (!value) throw new Error("probe assertion failed");
}

function id(seed: number): string {
  return Buffer.from(Uint8Array.from({ length: 16 }, (_value, index) => (seed + index) & 0xff)).toString("base64url");
}

function generateCertificates(root: string): { ca: string; goodCert: string; goodKey: string; wrongCert: string; wrongKey: string } {
  const run = (...args: string[]): void => { execFileSync("openssl", args, { cwd: root, stdio: "ignore" }); };
  run("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.pem", "-subj", "/CN=Mkrate Wave D Test CA", "-days", "1");
  for (const [name, hostname] of [["good", "bridge.localhost"], ["wrong", "wrong.localhost"]] as const) {
    run("req", "-newkey", "rsa:2048", "-nodes", "-keyout", `${name}.key`, "-out", `${name}.csr`, "-subj", `/CN=${hostname}`);
    const extension = join(root, `${name}.ext`);
    writeFileSync(extension, `subjectAltName=DNS:${hostname}\n`, { mode: 0o600 });
    run("x509", "-req", "-in", `${name}.csr`, "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-out", `${name}.pem`, "-days", "1", "-extfile", extension);
  }
  for (const file of ["ca.key", "ca.pem", "good.key", "good.csr", "good.pem", "wrong.key", "wrong.csr", "wrong.pem"]) chmodSync(join(root, file), 0o600);
  return {
    ca: join(root, "ca.pem"),
    goodCert: join(root, "good.pem"),
    goodKey: join(root, "good.key"),
    wrongCert: join(root, "wrong.pem"),
    wrongKey: join(root, "wrong.key"),
  };
}

async function listen(cert: string, key: string): Promise<RunningServer> {
  const https = createServer({ cert: readFileSync(cert), key: readFileSync(key) });
  const wss = new NodeWebSocketServer({ server: https, perMessageDeflate: false });
  await new Promise<void>((resolve) => https.listen(0, "::", resolve));
  const address = https.address();
  if (address === null || typeof address === "string") throw new Error("address unavailable");
  return { https, wss, origin: `wss://bridge.localhost:${address.port}` };
}

async function close(server: RunningServer): Promise<void> {
  for (const client of server.wss.clients) client.terminate();
  server.wss.close();
  server.https.closeAllConnections();
  await new Promise<void>((resolve) => server.https.close(() => resolve()));
}

async function main(): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "mkrate-node-wss-probe-"));
  chmodSync(root, 0o700);
  const running: RunningServer[] = [];
  try {
    const certificates = generateCertificates(root);
    const good = await listen(certificates.goodCert, certificates.goodKey);
    running.push(good);
    const received: string[] = [];
    let extensions: string | undefined;
    let connectionCount = 0;
    good.wss.on("connection", (socket, request) => {
      connectionCount += 1;
      extensions = request.headers["sec-websocket-extensions"];
      socket.on("message", (data) => received.push(data.toString("utf8")));
    });
    const ackPath = join(root, "withheld-ack.json");
    const factory = new TestOnlyNodeWssFactory({ caCertPath: certificates.ca, tlsServerName: "bridge.localhost", withheldAckPath: ackPath });
    const observer: BridgeTransportObserver = { connectionEpoch: 1, onFrame: () => undefined, onClose: () => undefined };
    const connection = await factory.open(good.origin, "/v1/mobile", observer);
    factory.armWithholdNextRotationAck();
    const frame = serializeBridgeMessage({
      type: "mobile.token.rotate-ack",
      deploymentId: id(1),
      instanceId: id(2),
      bindingId: id(3),
      rotationRequestId: id(4),
      requestId: id(5),
      version: 1,
    });
    connection.send(frame);
    await new Promise((resolve) => setTimeout(resolve, 25));
    assert(received.length === 0 && extensions === undefined);
    factory.disconnectCurrent();
    const restartedFactory = new TestOnlyNodeWssFactory({
      caCertPath: certificates.ca,
      tlsServerName: "bridge.localhost",
      withheldAckPath: ackPath,
    });
    await restartedFactory.open(good.origin, "/v1/mobile", { ...observer, connectionEpoch: 2 });
    restartedFactory.releaseWithheldAck();
    await new Promise((resolve) => setTimeout(resolve, 25));
    const receivedAfterRelease = [...received];
    assert(receivedAfterRelease.length === 1 && receivedAfterRelease[0] === frame && connectionCount === 2);
    restartedFactory.disconnectCurrent();
    await close(good);
    running.splice(running.indexOf(good), 1);

    const oversized = await listen(certificates.goodCert, certificates.goodKey);
    running.push(oversized);
    let closeCode: number | null = null;
    let serverCloseCode: number | null = null;
    let deliveredFrames = 0;
    oversized.wss.on("connection", (socket) => {
      socket.on("close", (code) => { serverCloseCode = code; });
      socket.send("x".repeat(SECURITY_LIMITS.websocketMaxPayloadBytes + 1));
    });
    const boundedFactory = new TestOnlyNodeWssFactory({ caCertPath: certificates.ca, tlsServerName: "bridge.localhost", withheldAckPath: join(root, "bounded-ack.json") });
    await boundedFactory.open(oversized.origin, "/v1/mobile", { connectionEpoch: 1, onFrame: () => { deliveredFrames += 1; }, onClose: (code) => { closeCode = code; } });
    const started = Date.now();
    while ((closeCode === null || serverCloseCode === null) && Date.now() - started < 2_000) await new Promise((resolve) => setTimeout(resolve, 20));
    assert(closeCode !== null && serverCloseCode === 1009 && deliveredFrames === 0);
    await close(oversized);
    running.splice(running.indexOf(oversized), 1);

    const wrong = await listen(certificates.wrongCert, certificates.wrongKey);
    running.push(wrong);
    const wrongFactory = new TestOnlyNodeWssFactory({ caCertPath: certificates.ca, tlsServerName: "bridge.localhost", withheldAckPath: join(root, "wrong-ack.json") });
    let rejected = false;
    try {
      await wrongFactory.open(wrong.origin, "/v1/mobile", observer);
    } catch (error) {
      rejected = error instanceof Error && error.message === "TLS_OR_WSS_OPEN_FAILED";
    }
    assert(rejected);
  } finally {
    for (const server of running) await close(server).catch(() => undefined);
    rmSync(root, { recursive: true, force: true });
  }
}

main().catch(() => { process.exitCode = 1; });
