# Pairing contract

## Goals

Pair one mobile installation with exactly one desktop instance behind one
Bridge deployment at a time, requiring desktop presence and explicit human
approval before any credential is issued. Pairing never grants authority over
any other desktop instance or Bridge deployment.

This replaces the earlier Noise-handshake/SAS pairing design. Trust now comes
from three things: the user chose to connect to a specific, self-hosted
Bridge URL; TLS protects that connection; and a human explicitly approves
the request on the desktop. No client-side cryptographic handshake or SAS
comparison is required for v1.

## Preconditions

The desktop MUST:

1. show a dedicated pairing surface that is visibly open;
2. hold an active, short-lived enrollment lease;
3. create fresh single-use QR/manual lookup material; and
4. invalidate that material immediately when the surface is hidden, closed,
   disconnected, the lease expires, or the request completes.

A background or previously opened screen MUST NOT silently keep enrollment
enabled. Mobile must already be connected to the user's chosen Bridge URL
(see [connection-state model](#mobile-connection-state-model)) before it can
submit an enrollment code.

## QR flow

1. Desktop opens a leased pairing session and displays a QR payload
   containing the Bridge URL (or confirms the currently connected one), the
   Bridge's `deploymentId`, and a short-lived one-time enrollment code.
2. Mobile scans it, connects to the encoded Bridge URL over TLS, and submits
   the one-time code.
3. The Bridge forwards the enrollment request to the desktop instance, which
   displays the requesting device's name and any other safe context.
4. A desktop user explicitly approves or rejects the request.
5. On approval, the Bridge mints a fresh opaque per-binding token, stores
   only its canonical domain-separated SHA-256 token hash/verifier plus
   non-secret binding metadata, and returns the raw token to mobile exactly
   once. Mobile never proposes the token; it stores the Bridge-issued token in
   platform secure storage and shows the desktop identity before entering the
   authenticated state.

Scanning a QR code alone is insufficient authorization.

## Manual-code flow

Manual entry is a co-present recovery path for camera/accessibility
limitations, not a weaker remote enrollment flow.

1. Desktop displays a short-lived canonical manual code while its pairing
   lease is active.
2. Mobile submits the canonicalized code, scoped to the Bridge URL it is
   already connected to, under the Bridge's rate limits.
3. Desktop displays the requesting device's name and any other safe context.
4. Desktop approval follows the same explicit-approval step as the QR flow.

The manual code is lookup material, not a credential. It MUST NOT replace
desktop approval or token issuance.

## Mobile connection-state model

Mobile tracks one connection state per configured Bridge URL / desktop
binding:

```text
url-entry → tls-validating → enrolling → pending-approval → authenticated
                 │                                                │
                 └─ tls-untrusted                                 ├─→ reconnecting → authenticated
                                                                   │        └─→ resync-required → authenticated
                                                                   ├─→ token-expired
                                                                   ├─→ revoked
                                                                   └─→ deployment-mismatch
```

| State | Meaning |
|---|---|
| `url-entry` | User has not yet supplied a Bridge URL, or is editing it. |
| `tls-validating` | Client is establishing TLS to the entered Bridge URL. |
| `tls-untrusted` | The presented certificate is invalid, expired, or not trusted; the client fails closed and requires explicit user action before proceeding (never a silent downgrade). |
| `enrolling` | A QR/manual code has been submitted to the Bridge and is awaiting acceptance of the code itself (before desktop approval). |
| `pending-approval` | The Bridge accepted the code; a desktop user has not yet approved or rejected the request. |
| `authenticated` | A valid per-binding token is present and the session/event stream is active. |
| `reconnecting` | A previously authenticated binding lost its socket; the client is retrying with the stored token. |
| `resync-required` | Reconnected, but the stored replay cursor is unknown, expired, pruned, or failed integrity checks; a desktop-authored snapshot is required (see [event-contract.md](event-contract.md)). |
| `revoked` | The desktop or Bridge has revoked this binding's token; the client MUST discard local secrets for it and requires fresh enrollment. |
| `token-expired` | The token's bounded lifetime elapsed without rotation; the client requires rotation or fresh enrollment. |
| `deployment-mismatch` | The Bridge reachable at this URL reports a different canonical `deploymentId` than the one this binding was created against (e.g., the domain now points at a different or rebuilt deployment); the client MUST NOT use the stored token for its `(deploymentId, instanceId, bindingId)` tuple against a mismatched deployment and must surface this distinctly from a simple connectivity failure. |

The UI MUST make every non-`authenticated` state visibly distinct and MUST
NOT present `enrolling` or `pending-approval` as connected, or a
`token-expired`/`revoked`/`deployment-mismatch` binding as merely offline.

## State machine and terminal enrollment behavior

```text
idle → leased → request-pending → approved → installing → paired
                  ├→ rejected
                  ├→ timed-out
                  └→ cancelled
leased ────────────→ expired
paired ────────────→ revoked
```

- **Timeout/lease expiry:** erase pending enrollment material and require a
  new session/code. Late approvals and messages are rejected.
- **Rejection:** produce a non-sensitive terminal result, erase pending
  material, and do not reveal whether unrelated desktop instances exist.
- **Disconnect:** invalidate the visible pairing lease. Reconnection starts a
  new enrollment session; it does not revive a pending request.
- **Duplicate/race:** at most one accepted terminal outcome exists per
  request. Competing or replayed requests fail closed.
- **Partial install:** never expose a usable half-binding. Recover by rolling
  back and pairing again unless the canonical protocol defines a verified
  idempotent completion.

## Revocation and reinstall

- Desktop revocation invalidates only the named binding and is enforced on
  its next authenticated action against the Bridge. Mobile deletes that
  binding's local secrets and cached sensitive content when it learns of
  revocation.
- Revoking one binding MUST NOT delete or weaken unrelated bindings on the
  same phone, desktop instance, or Bridge deployment.
- App uninstall/reinstall is treated as a **new device installation** with a
  new `deviceId` and no carried-over token. Old bindings do not silently
  restore from backup.
- A restored backup MUST NOT reactivate an old binding. If the OS restores
  non-secret metadata, it remains disconnected and requires fresh
  enrollment.
- Lost-device recovery is desktop-side revocation followed by pairing a new
  installation; there is no recovery phrase or cross-deployment master
  credential in v1.

## UX acceptance checks

The future UI MUST make Bridge/desktop identity, expiry, pending approval,
rejection, revocation, deployment mismatch, and uncertain connectivity
visible and accessible. It MUST NOT phrase a submitted request as paired
until desktop approval and atomic token installation both succeed.
