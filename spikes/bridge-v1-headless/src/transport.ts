// Injected transport boundaries so the client can run against a real socket,
// a deterministic fake server, or a future React Native WebSocket without any
// code change here.

export interface WebSocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface Clock {
  now(): number;
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Wraps a platform WebSocket (global `WebSocket`, e.g. Node/Bun/browser) as a
 * {@link WebSocketLike}. Not used by the deterministic test suite; only
 * exercised against a real Bridge URL from the CLI driver.
 */
export function defaultWebSocketFactory(url: string): WebSocketLike {
  const socket = new WebSocket(url);
  const wrapper: WebSocketLike = {
    send: (data) => socket.send(data),
    close: (code, reason) => socket.close(code, reason),
    onopen: null,
    onclose: null,
    onerror: null,
    onmessage: null,
  };
  socket.onopen = () => wrapper.onopen?.();
  socket.onclose = (event) => wrapper.onclose?.({ code: event.code, reason: event.reason });
  socket.onerror = () => wrapper.onerror?.({});
  socket.onmessage = (event) => wrapper.onmessage?.({ data: String(event.data) });
  return wrapper;
}
