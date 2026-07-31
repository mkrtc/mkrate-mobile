# Client conformance gate

## Rule

No future Mkrate Mobile build is beta-ready merely because it can connect or
render chat. The selected React Native runtime and native stack MUST
reproduce the canonical **Mkrate Bridge protocol** fixture suite on every
supported platform before beta distribution.

This gate applies to any chosen:

- TLS/certificate validation behavior;
- secure storage/Keychain/Keystore bridge for the per-binding token;
- QR scanner and camera permission stack;
- foreground/background WebSocket and app-lifecycle transport;
- push notification integration; and
- serialization, randomness, time, persistence, and native bridge involved in
  protocol behavior.

A production-oriented platform-independent Bridge client core now exists under
`packages/client-core`. It consumes the local byte-bound protocol artifact and
implements lifecycle/correlation/storage contracts. Wave D adds a test-only
Node WSS adapter and subprocess-persistent JSON vault/replica; no React Native
composition or production platform WSS/database/secure-token-storage
implementation is selected yet.

## Historical native evidence (superseded design)

The `spikes/expo-prebuild` lab recorded native crypto/Noise/vault feasibility
evidence (Rust Ed25519/X25519/Noise XX/IK/SAS fixtures, Android JNI
packaging, an API 36 x86_64 emulator runtime probe) against the **retired
opaque-relay design**. That evidence is historical only. It does not
describe or satisfy the current token-based Bridge conformance requirements
below, and none of it is treated as progress toward this gate. See
[the runtime decision brief](decisions/react-native-runtime.md) for what
narrow Expo/React Native runtime-feasibility conclusions, if any, still carry
forward.

## Canonical inputs

The Bridge protocol package is the sole canonical owner of protocol schemas,
encoders, token/enrollment semantics, security limits, safe ranges, and
fixtures, distributed as a version-pinned `@mkrate/bridge-protocol` package.
For the current vertical slice, Mobile consumes the exact vendored artifact
`vendor/mkrate-bridge-protocol-1.0.1.tgz` and verifies it against the root
artifact lock; external publication remains a separate release decision. It
MUST NOT copy schemas or fixture logic into this repository.

## Required fixture classes

The future harness must run shared positive and negative fixtures for:

1. strict message decoding, version rejection, canonical byte encoding, and
   size/resource bounds;
2. TLS validation behavior for the configured Bridge URL, including
   untrusted/expired/mismatched-hostname certificates failing closed;
3. enrollment code submission (QR and manual), including expiry, rate
   limiting, and rejection of a code outside its lease;
4. desktop approval/rejection outcomes and atomic token issuance;
5. Bridge-issued opaque token verification, including missing, malformed,
   expired, revoked, and deployment-mismatched tokens;
6. token rotation, including in-flight-request handling during rotation;
7. replay, duplicate, downgrade, wrong-desktop/wrong-deployment, stale-epoch,
   malformed input, and tamper rejection at the protocol-message level;
8. ordered event identity, dedupe, gap, cursor replay, snapshot/resync,
   conflict, and visible error preservation; and
9. request idempotency and authoritative delivery outcomes.

Exact fixture names and bytes belong to the canonical Bridge protocol
artifact, not this document.

## Current status (2026-07-31)

A canonical Bridge protocol artifact exists for the local vertical slice. The
new production-oriented client core verifies the tarball and installed package
bytes plus canonical fixture inputs, and adversarial host tests cover reducer
transitions, tuple/correlation substitution, async-vault fencing, durable
rotation/revocation, terminal resync, logger canaries, deadlines, and bounded
reconnect. The unchanged headless spike is archived at its historical 1.0.0
pin and is not a current conformance gate.

The client-core foundation remains a scoped host PASS, not native or beta
conformance. Focused Wave D Mobile tests now cover real Node TLS/WSS with an
explicit test CA, hostname mismatch, compression disabled, payload bounds,
crash-atomic test-only file storage, restart-fenced same-ID command
reconciliation, a sticky durable `resync-required` state cleared only by atomic
replica replacement, and persisted rotation acknowledgements released through
a newly opened WSS connection. The closed driver requires an authenticated
core phase before releasing such an acknowledgement; authenticated
Bridge-restart behavior remains part of the integrated cross-repository gate.
Integrated Bridge/Desktop/Mobile results remain a separate Wave D gate. Native
token storage, platform TLS/WSS, React
Native enrollment UI, production local database behavior, platform lifecycle,
and device fixture execution still do not exist. Historical Expo/Rust evidence
remains limited to native-module feasibility against the retired relay/Noise
design.

## Native/platform acceptance matrix

Each supported iOS and Android minimum/target combination must still
demonstrate:

- TLS trust evaluation, including user-facing handling of untrusted
  certificates;
- secure-store isolation across two bindings on different desktop
  instances/Bridge deployments;
- non-backup/non-migration behavior for v1 tokens;
- rotation, deletion, revocation, reinstall, lockout, and partial-write
  recovery;
- camera denied/restricted/unavailable and manual-code accessibility paths;
- app foreground/background/suspend/terminate/relaunch reconnect semantics;
- bounded reconnect, duplicate socket, stale push, and offline behavior;
- no plaintext tokens/session content in logs, crash reports, analytics,
  push, clipboard, or ordinary storage; and
- timeline fidelity for provider limits, tool/backend/session failures,
  interrupted turns, subagent links, and uncertain request delivery.

## CI/release enforcement

Before beta, CI MUST:

1. fetch/verify the exact pinned canonical Bridge protocol artifact and
   provenance, once one is published;
2. run fixture parity on supported platforms or representative
   device/simulator jobs with documented hardware-only coverage;
3. fail on missing, skipped, changed, or locally re-authored canonical
   fixtures;
4. record the protocol version/digest in build provenance; and
5. block release when native dependency or protocol pins change without
   security and compatibility review.

A mock transport is useful for UI tests but cannot satisfy this gate.

## Exit evidence

The beta review requires a versioned compatibility matrix, passing fixture
artifacts, secure-storage behavior report, native dependency/licensing
review, background/push failure-mode report, threat-model update, and
confirmation that no Bridge/package availability is claimed without separate
self-hosted deployment or publication evidence.
