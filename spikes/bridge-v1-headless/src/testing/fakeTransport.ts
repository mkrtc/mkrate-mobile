import { BYTE_LENGTHS, encodeBase64Url, parseMobileClientMessage, serializeBridgeMessage, type MobileClientMessage, type MobileServerMessage } from "@mkrate/bridge-protocol";
import type { Clock, WebSocketFactory, WebSocketLike } from "../transport.js";

export class ManualClock implements Clock {
  #now: number;
  readonly #timers = new Map<number, { readonly at: number; readonly callback: () => void }>();
  #next = 1;

  constructor(startMs = 1_800_000_000_000) {
    this.#now = startMs;
  }

  now(): number {
    return this.#now;
  }

  setTimeout(callback: () => void, delayMs: number): unknown {
    const id = this.#next++;
    this.#timers.set(id, { at: this.#now + delayMs, callback });
    return id;
  }

  clearTimeout(handle: unknown): void {
    if (typeof handle === "number") this.#timers.delete(handle);
  }

  advance(ms: number): void {
    this.#now += ms;
    for (const [id, timer] of [...this.#timers.entries()].sort((a, b) => a[1].at - b[1].at)) {
      if (timer.at <= this.#now) {
        this.#timers.delete(id);
        timer.callback();
      }
    }
  }
}

export class FakeWebSocket implements WebSocketLike {
  onopen: (() => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: ((event: { message?: string }) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  readonly url: string;
  readonly server: FakeBridgeServer;
  closed = false;
  failNextSend = false;

  constructor(url: string, server: FakeBridgeServer) {
    this.url = url;
    this.server = server;
  }

  send(data: string): void {
    if (this.closed) throw new Error("socket closed");
    this.server.receive(this, data);
    if (this.failNextSend) {
      this.failNextSend = false;
      throw new Error("deterministic ambiguous send failure");
    }
  }

  close(code = 1000, reason = "closed"): void {
    this.closed = true;
    this.onclose?.({ code, reason });
  }

  error(message = "deterministic socket error"): void {
    this.onerror?.({ message });
  }

  deliver(message: MobileServerMessage): void {
    if (this.closed) throw new Error("cannot deliver to closed fake socket");
    this.onmessage?.({ data: serializeBridgeMessage(message) });
  }
}

export class FakeBridgeServer {
  readonly sockets: FakeWebSocket[] = [];
  readonly received: Array<{ readonly socket: FakeWebSocket; readonly message: MobileClientMessage }> = [];

  factory(): WebSocketFactory {
    return (url: string) => {
      const socket = new FakeWebSocket(url, this);
      this.sockets.push(socket);
      queueMicrotask(() => socket.onopen?.());
      return socket;
    };
  }

  get latestSocket(): FakeWebSocket {
    const socket = this.sockets.at(-1);
    if (socket === undefined) throw new Error("No fake socket has connected");
    return socket;
  }

  get messages(): readonly MobileClientMessage[] {
    return this.received.map((entry) => entry.message);
  }

  receive(socket: FakeWebSocket, data: string): void {
    this.received.push({ socket, message: parseMobileClientMessage(data) });
  }

  send(message: MobileServerMessage, socket: FakeWebSocket = this.latestSocket): void {
    socket.deliver(message);
  }

  lastClientMessage<T extends MobileClientMessage["type"]>(type?: T): Extract<MobileClientMessage, { type: T }> | MobileClientMessage {
    const messages = type === undefined ? this.messages : this.messages.filter((message) => message.type === type);
    const message = messages.at(-1);
    if (message === undefined) throw new Error(`No client message${type === undefined ? "" : ` of type ${type}`}`);
    return message as Extract<MobileClientMessage, { type: T }>;
  }
}

export function deterministicIds(seed = 7): {
  requestId(): string;
  pairingRequestId(): string;
  commandId(): string;
  idempotencyKey(): string;
  deviceId(): string;
} {
  let next = 0;
  const make = () => {
    const bytes = new Uint8Array(BYTE_LENGTHS.opaqueId);
    bytes.fill(seed & 0xff);
    const view = new DataView(bytes.buffer);
    view.setUint32(BYTE_LENGTHS.opaqueId - 4, ++next, false);
    return encodeBase64Url(bytes);
  };
  return {
    requestId: make,
    pairingRequestId: make,
    commandId: make,
    idempotencyKey: make,
    deviceId: make,
  };
}

export async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}
