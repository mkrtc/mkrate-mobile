import {
  parseMobileClientMessage,
  SECURITY_LIMITS,
} from "@mkrate/bridge-protocol";
import type {
  BridgeTransportConnection,
  BridgeTransportFactory,
  BridgeTransportObserver,
} from "../../src/index.js";
import {
  atomicWritePrivateJson,
  readJsonFile,
  readPrivateUtf8,
  removePrivateFile,
} from "./files.js";
import { NodeWebSocket, type RawData } from "./ws-package.js";

interface WithheldAckDocument {
  readonly version: 1;
  readonly frame: string;
}

function parseWithheldAck(value: unknown): WithheldAckDocument {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("WITHHELD_ACK_CORRUPT");
  const source = value as Record<string, unknown>;
  if (source.version !== 1 || typeof source.frame !== "string") throw new Error("WITHHELD_ACK_CORRUPT");
  const message = parseMobileClientMessage(source.frame);
  if (message.type !== "mobile.token.rotate-ack") throw new Error("WITHHELD_ACK_CORRUPT");
  return { version: 1, frame: source.frame };
}

class TestOnlyNodeWssConnection implements BridgeTransportConnection {
  readonly #socket: InstanceType<typeof NodeWebSocket>;
  readonly #observer: BridgeTransportObserver;
  readonly #ackPath: string;
  #suppressClose = false;
  #withholdNextRotationAck = false;

  constructor(socket: InstanceType<typeof NodeWebSocket>, observer: BridgeTransportObserver, ackPath: string) {
    this.#socket = socket;
    this.#observer = observer;
    this.#ackPath = ackPath;
    socket.on("message", (data: RawData, isBinary: boolean) => {
      if (isBinary) {
        this.#socket.close(1003, "text-required");
        return;
      }
      const frame = data.toString("utf8");
      if (Buffer.byteLength(frame, "utf8") > SECURITY_LIMITS.websocketMaxPayloadBytes) {
        this.#socket.close(1009, "payload-too-large");
        return;
      }
      this.#observer.onFrame(frame);
    });
    socket.on("close", (code: number) => {
      if (!this.#suppressClose) this.#observer.onClose(code);
    });
    socket.on("error", () => {
      // The close event is the only post-open signal exposed to the core. Never
      // forward raw TLS/network errors because they may contain host paths.
    });
  }

  send(frame: string): void {
    if (this.#socket.readyState !== NodeWebSocket.OPEN) throw new Error("WSS_NOT_OPEN");
    const parsed = parseMobileClientMessage(frame);
    if (parsed.type === "mobile.token.rotate-ack" && this.#withholdNextRotationAck) {
      this.#withholdNextRotationAck = false;
      atomicWritePrivateJson(this.#ackPath, { version: 1, frame });
      return;
    }
    this.#socket.send(frame, { binary: false, compress: false });
  }

  close(code: number, reason: string): void {
    this.#socket.close(code, reason);
  }

  disconnectWithoutCoreClose(): void {
    this.#suppressClose = true;
    this.#socket.close(1000, "e2e-disconnect");
  }

  armWithholdNextRotationAck(): void {
    this.#withholdNextRotationAck = true;
  }

  sendPersistedAck(): void {
    if (this.#socket.readyState !== NodeWebSocket.OPEN) throw new Error("WSS_NOT_OPEN");
    const document = parseWithheldAck(readJsonFile(this.#ackPath));
    this.#socket.send(document.frame, { binary: false, compress: false });
    removePrivateFile(this.#ackPath);
  }
}

export interface TestOnlyNodeWssFactoryOptions {
  readonly caCertPath: string;
  readonly tlsServerName: "bridge.localhost";
  readonly withheldAckPath: string;
}

/**
 * TEST-ONLY Node WSS adapter for headless interoperability evidence.
 *
 * It always enables normal certificate and hostname verification with one
 * explicit coordinator-provided CA. It is not a React Native/iOS/Android
 * transport implementation and makes no production platform WSS claim.
 */
export class TestOnlyNodeWssFactory implements BridgeTransportFactory {
  readonly #ca: string;
  readonly #tlsServerName: "bridge.localhost";
  readonly #withheldAckPath: string;
  #current: TestOnlyNodeWssConnection | null = null;
  #withholdNextRotationAck = false;

  constructor(options: TestOnlyNodeWssFactoryOptions) {
    this.#ca = readPrivateUtf8(options.caCertPath, 256 * 1024);
    this.#tlsServerName = options.tlsServerName;
    this.#withheldAckPath = options.withheldAckPath;
  }

  async open(origin: string, endpoint: string, observer: BridgeTransportObserver): Promise<BridgeTransportConnection> {
    const target = new URL(endpoint, origin);
    if (target.protocol !== "wss:" || target.hostname !== this.#tlsServerName || target.username !== "" || target.password !== "") {
      throw new Error("WSS_TARGET_REJECTED");
    }
    const socket = new NodeWebSocket(target, {
      ca: this.#ca,
      // `target.hostname` is required to equal `tlsServerName`; Node's default
      // tls.checkServerIdentity therefore verifies bridge.localhost. Supplying a
      // custom callback here would risk replacing, rather than strengthening,
      // the platform verifier.
      rejectUnauthorized: true,
      perMessageDeflate: false,
      maxPayload: SECURITY_LIMITS.websocketMaxPayloadBytes,
      followRedirects: false,
    });
    // Keep a permanent sanitized error sink because some runtimes can emit a
    // second socket error after the initial open rejection.
    socket.on("error", () => undefined);
    await new Promise<void>((resolve, reject) => {
      const opened = (): void => {
        cleanup();
        resolve();
      };
      const failed = (): void => {
        cleanup();
        reject(new Error("TLS_OR_WSS_OPEN_FAILED"));
      };
      const cleanup = (): void => {
        socket.off("open", opened);
        socket.off("error", failed);
      };
      socket.once("open", opened);
      socket.once("error", failed);
    });
    const connection = new TestOnlyNodeWssConnection(socket, observer, this.#withheldAckPath);
    if (this.#withholdNextRotationAck) {
      this.#withholdNextRotationAck = false;
      connection.armWithholdNextRotationAck();
    }
    this.#current = connection;
    return connection;
  }

  disconnectCurrent(): void {
    const current = this.#current;
    this.#current = null;
    if (current === null) throw new Error("WSS_NOT_OPEN");
    current.disconnectWithoutCoreClose();
  }

  armWithholdNextRotationAck(): void {
    if (this.#current !== null) this.#current.armWithholdNextRotationAck();
    else this.#withholdNextRotationAck = true;
  }

  releaseWithheldAck(): void {
    if (this.#current === null) throw new Error("WSS_NOT_OPEN");
    this.#current.sendPersistedAck();
  }
}
