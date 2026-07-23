# Pairing contract

## Goals

Pair one mobile installation with exactly one desktop binding at a time while
requiring desktop presence, explicit human approval, and cryptographic
possession. Pairing never grants authority over any other desktop.

## Preconditions

The desktop MUST:

1. show a dedicated pairing surface that is visibly open;
2. hold an active, short-lived pairing lease;
3. create fresh single-session QR/manual lookup material; and
4. invalidate that material immediately when the surface is hidden, closed,
   disconnected, the lease expires, or the request completes.

A background or previously opened screen MUST NOT silently keep pairing enabled.
The relay target `relay.mkrate.ru` is future design context, not a live-service
claim.

## QR flow

1. Desktop opens a leased pairing session and displays a QR payload containing
   only canonical, short-lived lookup/bootstrap material.
2. Mobile scans it, creates fresh per-binding Ed25519 and X25519 keys, starts the
   canonical Noise XX pairing handshake, and proves relay-auth possession as
   defined by the canonical protocol.
3. Desktop displays the requesting device name and binding context.
4. A desktop user explicitly approves or rejects the request.
5. On approval, both peers finish the authenticated transcript and install the
   binding credentials atomically. Mobile shows the desktop identity before
   entering the connected state.

Scanning a QR code alone is insufficient authorization.

## Manual-code flow

Manual entry is a co-present recovery path for camera/accessibility limitations,
not a weaker remote enrollment flow.

1. Desktop displays a short-lived canonical manual code while its pairing lease
   is active.
2. Mobile submits the canonicalized code under relay rate limits and performs
   the same fresh-key and Noise XX flow as QR pairing.
3. Both devices derive and display the same **five-word SAS** from the approved
   canonical transcript.
4. The user compares all five words on phone and desktop.
5. Desktop approval is enabled only after explicit confirmation that the words
   match. A mismatch MUST abort; neither side may offer “continue anyway.”

The manual code is lookup material, not a credential. It MUST NOT replace
possession proof, Noise authentication, SAS comparison, or desktop approval.

## State machine and terminal behavior

```text
idle → leased → request-pending → approved → installing → paired
                  ├→ rejected
                  ├→ timed-out
                  └→ cancelled
leased ────────────→ expired
paired ────────────→ revoked
```

- **Timeout/lease expiry:** erase pending handshake secrets and require a new
  session/code. Late approvals and messages are rejected.
- **Rejection:** produce a non-sensitive terminal result, erase pending material,
  and do not reveal whether unrelated desktop identities exist.
- **Disconnect:** invalidate the visible pairing lease. Reconnection starts a
  new pairing session; it does not revive a pending request.
- **Duplicate/race:** at most one accepted terminal outcome exists per request.
  Competing or replayed requests fail closed.
- **SAS mismatch:** abort both sides, erase pending material, and advise starting
  again in a trusted setting.
- **Partial install:** never expose a usable half-binding. Recover by rolling
  back and pairing again unless the canonical protocol defines a verified
  idempotent completion.

## Revocation and reinstall

- Desktop revocation invalidates only the named binding and is enforced on its
  next authenticated action. Mobile deletes that binding's local secrets and
  cached sensitive content when it learns of revocation.
- Revoking one desktop binding MUST NOT delete or weaken unrelated desktop
  bindings on the same phone.
- App uninstall/reinstall is treated as a **new device installation** with a new
  `deviceId` and fresh keys. Old bindings do not silently restore from backup.
- A restored backup MUST NOT reactivate an old binding. If the OS restores
  non-secret metadata, it remains disconnected and requires fresh pairing.
- Lost-device recovery is desktop-side revocation followed by pairing a new
  installation; there is no recovery phrase or cross-PC master credential in v1.

## UX acceptance checks

The future UI MUST make desktop identity, expiry, pending approval, SAS mismatch,
rejection, revocation, and uncertain connectivity visible and accessible. It
MUST NOT phrase a submitted request as paired until transcript verification,
explicit approval, and atomic credential installation all succeed.
