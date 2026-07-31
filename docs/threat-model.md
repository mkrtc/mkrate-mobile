# Threat model

## Scope and assumptions

This threat model covers the planned mobile client, desktop connector
boundary, and a **self-hosted, single-tenant Bridge** that its own operator
trusts. A production-oriented platform-independent client core now enforces
host-level lifecycle, tuple/correlation, storage-interface, resync, and logging
policy (see [conformance.md](conformance.md)). A test-only Node WSS adapter and
subprocess-persistent JSON vault/replica now support Wave D headless evidence;
no platform vault/WSS/database adapter or native client evidence exists yet.
TLS/WSS protects network
transport between mobile, desktop, and the Bridge. Unlike the earlier design,
this architecture does **not** add a further end-to-end-encryption layer
above TLS for v1: the Bridge is trusted by the person who deployed it, and
may see plaintext application data while it is in transit through the
process. The accepted trade-off is documented below, not hidden.

## Protected assets

- Bridge-issued opaque per-binding tokens and their hashed verifiers;
- pairing/enrollment codes, leases, and pending approval state;
- session content, event ordering, files, tool results, and request intent;
- desktop/source credentials, which MUST remain on the desktop;
- Bridge deployment, device, binding, session, event, and correlation
  identifiers; and
- the integrity of visible success, failure, interruption, and delivery
  state.

## Trust boundaries

| Boundary | Trusted for | Not trusted for |
|---|---|---|
| Bridge (self-hosted, single-tenant) | TLS-terminated transport routing, enrollment/pairing coordination, token verification, presence, metadata-only audit logging, within its own deployment | Persisting or logging session/tool/file payload content; acting as authority across a different Bridge deployment; substituting for desktop approval or desktop authority |
| Mobile OS secure storage | Enforcing configured token access on a non-compromised device | Protecting data on a rooted/jailbroken or fully compromised device |
| Mobile app | Display, local encrypted replica, request intent | Authoritative execution or cross-desktop/cross-deployment grants |
| Desktop instance | Its own sessions, execution, policy, replay, revocation, and explicit approval of pairing requests | Another desktop instance's state or credentials, even behind the same Bridge |
| Push provider | Delivering a wakeup hint | Session content, authority, or proof of request execution |
| Camera/manual channel | Enrollment lookup while a desktop pairing surface is leased | Authentication without desktop approval |

## Adversaries and failures

The design MUST account for:

- the operator of a **different** Bridge deployment than the one a binding
  was created against (deployment mismatch);
- a network attacker despite TLS, including downgrade and endpoint
  confusion, and an untrusted/invalid TLS certificate presented by a Bridge
  URL;
- a remote attacker guessing or harvesting one-time enrollment codes;
- a nearby attacker scanning a QR code or racing an enrollment request before
  a legitimate user approves it;
- a stolen phone, compromised mobile app, rooted/jailbroken device, or
  restored device backup;
- a revoked or expired binding token attempting continued use through cached
  credentials;
- one desktop instance attempting to claim another desktop instance's
  namespace, even behind the same Bridge deployment;
- stale push messages and duplicate/background reconnects;
- malformed, oversized, or unknown-version protocol input;
- local storage corruption, partial writes, rollback, and clock skew;
- compromised or substituted npm/tarball/native dependencies, generated
  native drift, debug/release divergence, and fixture downgrades;
- a JavaScript/native bridge that exports token bytes or misleading
  mock/debug evidence; and
- UI failure that hides a provider limit, tool/backend error, interrupted
  turn, or uncertain request outcome.

## Accepted trust trade-off: the Bridge is not zero-knowledge

Because a Bridge deployment is self-hosted and single-tenant, its owner is
assumed to already control (or reasonably trust) the host it runs on. This
architecture deliberately does **not** require Noise handshakes, per-binding
Ed25519/X25519 keys, or a SAS ceremony to keep the Bridge process from
observing plaintext application data — that earlier design added
significant complexity for an adversary (a hostile third-party relay
operator) that no longer exists once every deployment belongs to its own
user. What the Bridge MUST still do is refuse to make that plaintext durable:
no payload persistence, no payload logging, metadata-only audit trails, and
strict per-binding scoping so a compromised or misconfigured Bridge cannot
silently gain cross-deployment reach.

A fully compromised or malicious Bridge host can still observe traffic
passing through it live. Users who do not trust their hosting environment
should not deploy a Bridge there; this residual risk is inherent to
self-hosting and is called out explicitly rather than concealed behind a
cryptographic layer this design does not build.

## Required controls

### Enrollment and identity

- Enrollment (QR or manual code) is possible only while a desktop pairing
  surface is visibly open and its short lease remains active.
- Every enrollment requires explicit desktop approval before the Bridge
  issues a token. Scanning a QR code or submitting a manual code alone is
  never sufficient authorization.
- The Bridge issues a fresh opaque token only after approval, scoped to
  exactly one `(deviceId, deploymentId, instanceId, bindingId)` tuple; no
  wildcard or cross-desktop/cross-deployment authority exists, and the client
  never proposes token material.
- The Bridge stores only the canonical domain-separated SHA-256 hash/verifier
  of each token (`mkrate-bridge/token-hash/v1`) plus non-secret binding
  metadata; the raw token is returned to the mobile client exactly once.

### Transport and protocol

- Every connection to a Bridge URL uses TLS/WSS. The client fails closed on
  an invalid, expired, self-signed-without-explicit-trust, or otherwise
  untrusted certificate rather than silently downgrading.
- Authenticated requests carry the per-binding opaque token and fail closed
  on missing, malformed, expired, revoked, or deployment-mismatched tokens.
- The client consumes pinned canonical schemas, encoders, and fixtures from
  the Bridge protocol's approved distribution channel; local schema copies
  are forbidden.
- Rate limiting, idempotent request IDs, bounded resources, and strict
  decoding are mandatory on enrollment and authenticated endpoints alike.

### Storage and UI

- Token material stays behind an application-owned native boundary in
  platform secure storage, preferably non-exportable and hardware-backed
  where available. Token bytes do not cross the JavaScript bridge more than
  necessary for use and never reach logs, crash reports, analytics, or
  clipboard. The current core defines only a tuple-scoped, compare-and-swap
  vault interface; its test vault is test-only and is not secure-storage
  evidence.
- Session replicas and logs exclude source credentials, hidden prompts, raw
  stacks, and sensitive tool input. Local content retention and at-rest
  encryption require a separate decision before beta.
- The UI preserves ordered user-visible error events and distinguishes
  connectivity state from authoritative persisted request failure.
- The owning Bridge deployment and desktop instance are visible where
  confusion could cause cross-desktop or cross-deployment action.

## Residual risks and non-goals

- A fully compromised desktop can expose everything it authoritatively owns.
- A fully compromised mobile OS can observe displayed plaintext and user
  input.
- A fully compromised, malicious, or negligently operated Bridge host can
  observe live application-layer traffic passing through it; this design
  accepts that risk in exchange for simplicity, given the Bridge is
  self-hosted by its own trusted owner (see the trade-off section above).
- Availability is not guaranteed; Bridge, network, or desktop outages remain
  visible failures.
- The mobile app does not back up or recover desktop/source credentials.
- Push notifications cannot guarantee delivery and are not an event log.
- Expo/CNG reduces checked-in native drift but does not prove generated-project,
  native-library, signing, or device security; those remain evidence gates.

## Current client-core controls and residual platform gap

The production-oriented core accepts logs only through a closed metadata union;
raw wire frames, tokens, pairing material, and application payload have no
logger field. Authentication, token operations, commands, subscriptions, and
timeline events are fenced by the exact binding tuple and current connection
or operation epoch. Rotation is acknowledged to the Bridge only after the vault
reports a durable compare-and-swap commit; the Wave D driver can persist a
withheld acknowledgement across process restart but releases it only from a
new authenticated core connection. Revoke settles to the caller only after
tuple-scoped vault and replica cleanup commit, and the test driver persists the
safe revoked marker across restart. Resync remains terminal, is surfaced as a
distinct safe driver state, and cannot be cleared through the general command
surface: only a replacement snapshot transaction commits recovery. Test-only
same-ID reconciliation persists identifiers and canonical input in a private
0600 state file while exposing neither through the closed control output; every
same-ID attempt is fenced to a new physical process lifetime.

These controls cannot prove that a future Keychain/Keystore adapter is atomic,
non-backed-up, hardware-bound, or secret-safe. The Wave D test-only adapters can
exercise explicit test-CA trust, hostname failure, atomic file replacement, and
process restart on the host, but cannot prove platform TLS, native secure
storage, encrypted database durability, backup behavior, or device lifecycle.
Those remain separate platform gates, not implicit properties of the core.

## Historical native evidence (superseded design)

Native crypto/Noise feasibility evidence recorded under
`spikes/expo-prebuild` (Rust Ed25519/X25519/Noise/SAS fixtures, Android JNI
packaging, emulator runtime) was gathered against the retired opaque-relay
design. It is retained as historical evidence of Expo/React Native
native-module feasibility only; it does not describe or satisfy any current
Bridge-token requirement above, and no crypto/Noise/vault work from it
carries forward as a v1 requirement.

## Review triggers

Re-run this threat model before choosing native dependencies, changing
enrollment or recovery, adding analytics/crash reporting, storing files
offline, enabling push content, changing Bridge metadata, or introducing any
Mkrate-operated hosted backend.
