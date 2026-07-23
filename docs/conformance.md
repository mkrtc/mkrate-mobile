# Client conformance gate

## Rule

No future Mkrate Mobile build is beta-ready merely because it can connect or
render chat. The selected React Native runtime and native stack MUST reproduce
the canonical Mkrate Relay protocol and Noise fixture suite on every supported
platform before beta distribution.

This gate applies to any chosen:

- native cryptography/Noise implementation;
- secure storage/Keychain/Keystore bridge;
- QR scanner and camera permission stack;
- foreground/background WebSocket and app-lifecycle transport;
- push notification integration; and
- serialization, randomness, time, persistence, and native bridge involved in
  protocol behavior.

No implementation or library is selected in this repository yet.

## Canonical inputs

The Mkrate Relay repository is the sole canonical owner of protocol schemas,
encoders, transcript definitions, security limits, safe ranges, and fixtures.
The client MUST consume a separately approved, version-pinned distribution
artifact. It MUST NOT copy schemas or fixture logic into this repository.
Until that distribution channel exists, client protocol implementation remains
blocked.

## Required fixture classes

The future harness must run shared positive and negative fixtures for:

1. strict message decoding, version rejection, canonical byte encoding, and
   size/resource bounds;
2. `auth.begin → auth.challenge → auth.prove → auth.ok`, including indistinguishable
   unknown/revoked initiation behavior;
3. pairing request relay-auth possession payload/signature;
4. QR and manual lookup commitments;
5. Noise XX pairing approval transcripts and five-word SAS derivation;
6. Noise IK stream confirmation, endpoint/owner/epoch binding, rekey/closure;
7. Ed25519 verification and X25519 behavior, including invalid/non-canonical keys;
8. replay, duplicate, transcript substitution, downgrade, wrong desktop/binding,
   stale epoch, malformed input, and tamper rejection;
9. ordered event identity, dedupe, gap, cursor replay, snapshot/resync, conflict,
   and visible error preservation; and
10. request idempotency and authoritative delivery outcomes.

Exact fixture names and bytes belong to the canonical protocol artifact, not
this document.

## Native/platform acceptance matrix

Each supported iOS and Android minimum/target combination must demonstrate:

- cryptographic fixture parity in release-mode native builds;
- CSPRNG behavior and key-generation failure handling;
- secure-store isolation across two desktop bindings;
- non-backup/non-migration behavior for v1 private credentials;
- rotation, deletion, revocation, reinstall, lockout, and partial-write recovery;
- camera denied/restricted/unavailable and manual-code accessibility paths;
- app foreground/background/suspend/terminate/relaunch reconnect semantics;
- bounded reconnect, duplicate socket, stale push, and offline behavior;
- no plaintext secrets/session content in logs, crash reports, analytics, push,
  clipboard, or ordinary storage; and
- timeline fidelity for provider limits, tool/backend/session failures,
  interrupted turns, subagent links, and uncertain request delivery.

## CI/release enforcement

Before beta, CI MUST:

1. fetch/verify the exact pinned canonical protocol artifact and provenance;
2. run fixture parity on supported platforms or representative device/simulator
   jobs with documented hardware-only coverage;
3. fail on missing, skipped, changed, or locally re-authored canonical fixtures;
4. record the protocol version/digest in build provenance; and
5. block release when native dependency or protocol pins change without security
   and compatibility review.

A mock transport is useful for UI tests but cannot satisfy this gate.

## Exit evidence

The beta review requires a versioned compatibility matrix, passing fixture
artifacts, secure-storage behavior report, native dependency/licensing review,
background/push failure-mode report, threat-model update, and confirmation that
no live relay or package availability is claimed without separate deployment or
publication evidence.
