// Headless Mobile Bridge v1 connection states. These are deliberately more
// explicit than UI prose: QR/manual submission enters `pending-approval` until
// a correlated desktop approval/rejection arrives; approved token installation
// can be `credential-received` or `credential-unknown`; normal operation then
// authenticates with the Bridge-issued per-binding token.

export type ConnectionState =
  | { readonly kind: "idle" }
  | { readonly kind: "connecting"; readonly bridgeUrl: string }
  | { readonly kind: "negotiating"; readonly bridgeUrl: string; readonly requestId: string }
  | { readonly kind: "connection-interrupted"; readonly operation: "connect" | "negotiate" }
  | { readonly kind: "deployment-mismatch"; readonly expected: string; readonly actual: string }
  | { readonly kind: "pending-approval"; readonly pairingRequestId: string }
  | { readonly kind: "pairing-rejected"; readonly pairingRequestId: string; readonly reason: string }
  | { readonly kind: "pairing-interrupted" }
  | { readonly kind: "credential-received"; readonly bindingId: string }
  | { readonly kind: "credential-unknown"; readonly bindingId: string; readonly reason: string }
  | { readonly kind: "authenticating"; readonly bindingId: string; readonly requestId: string }
  | { readonly kind: "authenticated"; readonly bindingId: string; readonly connectionId: string }
  | { readonly kind: "reconnecting"; readonly bindingId: string; readonly attempt: number }
  | { readonly kind: "resync-required"; readonly bindingId: string; readonly sessionId: string; readonly currentCursor?: string }
  | { readonly kind: "token-expired"; readonly bindingId: string }
  | { readonly kind: "revoked"; readonly bindingId: string }
  | { readonly kind: "closed" };

export type ConnectionStateKind = ConnectionState["kind"];
