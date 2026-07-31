import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type WebSocket from "ws";
import type { WebSocketServer as WebSocketServerType } from "ws";

// Bun exposes a compatibility builtin under the bare `ws` specifier. Wave D
// deliberately loads the installed Node `ws` package by its package file so
// TLS ClientOptions (explicit CA, rejectUnauthorized, maxPayload) are honored.
const require = createRequire(import.meta.url);
const packageEntry = fileURLToPath(new URL("../../node_modules/ws/index.js", import.meta.url));

export const NodeWebSocket = require(packageEntry) as typeof WebSocket & {
  readonly WebSocketServer: typeof WebSocketServerType;
};
export const NodeWebSocketServer = NodeWebSocket.WebSocketServer;
export type { RawData } from "ws";
