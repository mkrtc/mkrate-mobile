// Strict Bridge URL profile (docs/architecture.md "Self-hosted Bridge model",
// docs/pairing.md connection-state model). wss:// is required in production.
// ws:// is accepted only for the exact loopback hosts below, and only when
// the caller explicitly opts into dev/test mode -- never as a silent
// downgrade and never inferred from the URL alone.

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

export class InsecureBridgeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InsecureBridgeUrlError";
  }
}

export interface BridgeUrlProfileOptions {
  /**
   * Explicit, non-default opt-in required to accept ws:// at all. Must never
   * be derived from the URL string itself.
   */
  readonly allowInsecureLoopback: boolean;
}

/**
 * Validates and normalizes a Bridge base URL (e.g. `wss://bridge.example.com`
 * or, in explicit dev/test mode only, `ws://127.0.0.1:8787`). Throws
 * {@link InsecureBridgeUrlError} on any profile violation. Never mutates a
 * ws:// URL into wss:// or vice versa -- the caller's scheme is honored only
 * when it passes this gate.
 */
export function assertBridgeUrlProfile(rawUrl: string, options: BridgeUrlProfileOptions): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new InsecureBridgeUrlError("Bridge URL is not a valid absolute URL");
  }

  if (url.username !== "" || url.password !== "") {
    throw new InsecureBridgeUrlError("Bridge URL must not embed credentials");
  }
  if (url.hash !== "") {
    throw new InsecureBridgeUrlError("Bridge URL must not include a fragment");
  }
  if (url.search !== "") {
    throw new InsecureBridgeUrlError("Bridge URL must not include a query string");
  }

  if (url.protocol === "wss:") {
    return url;
  }

  if (url.protocol !== "ws:") {
    throw new InsecureBridgeUrlError(`Bridge URL scheme must be wss: (got ${url.protocol})`);
  }

  if (!options.allowInsecureLoopback) {
    throw new InsecureBridgeUrlError(
      "ws:// is only permitted with explicit dev/test opt-in (allowInsecureLoopback)",
    );
  }
  if (!LOOPBACK_HOSTS.has(url.hostname)) {
    throw new InsecureBridgeUrlError(
      `ws:// dev/test mode only permits exact loopback hosts, got ${url.hostname}`,
    );
  }
  return url;
}

/** Builds the mobile-endpoint WebSocket URL for a validated Bridge base URL. */
export function mobileEndpointUrl(base: URL, path: string): string {
  const url = new URL(base.toString());
  url.pathname = path;
  return url.toString();
}
