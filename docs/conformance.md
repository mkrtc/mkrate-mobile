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

No production crypto/Noise or secure-vault implementation is selected. The
M1 lab now contains an application-owned Rust feasibility core plus a
Swift/Kotlin boundary that exposes only capabilities and redacted
`PASS`/`FAIL`/`BLOCKED` probe results. Rust primitives now cross-compile and
package behind a minimal Android JNI boundary. The redacted primitive probe
passes on an API 36 x86_64 emulator, but physical/arm64 runtime, opaque Noise
state, and secure vaults remain unproven. The combined
crypto/Noise and vault probes therefore remain `BLOCKED`.

## Canonical inputs

The Mkrate Relay repository is the sole canonical owner of protocol schemas,
encoders, transcript definitions, security limits, safe ranges, and fixtures.
The client MUST consume a separately approved, version-pinned distribution
artifact. It MUST NOT copy schemas or fixture logic into this repository.
The M1 lab consumes an exact clean local tarball from relay commit
`3a6982b302a58766e3aacd2cccfb6aa9a30a6003`, package `0.1.1`, SHA-256
`482dd403eff4e4bf639f03701ccf1eba7b368310b6e1682359de67207c0ab8e3`,
with ten-class fixture digest
`0ab6f84c72a3d54053dd14cc84228210478d6d2fa622b4ad5b4a5b42ac9ea551`.
The neutral bundle now includes exact signed transcript payload bytes, strict
ZIP-215 rejection material, XX/IK prologue/payload vectors, and exact IK route
AAD bytes so native code need not re-author canonical encoders.
This is prepublication package evidence only. Public npm provenance and full
native platform runtime conformance remain blocked.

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

## Current M1 status (2026-07-27)

Host crypto evidence is recorded in
[`m1-native-core-linux-2026-07-27.json`](../spikes/expo-prebuild/evidence/m1-native-core-linux-2026-07-27.json).
Android Rust build/package evidence is recorded in
[`m1-android-rust-jni-build-linux-2026-07-27.json`](../spikes/expo-prebuild/evidence/m1-android-rust-jni-build-linux-2026-07-27.json).
Scoped emulator runtime evidence is recorded in
[`m1-android-rust-jni-runtime-emulator-2026-07-27.json`](../spikes/expo-prebuild/evidence/m1-android-rust-jni-runtime-emulator-2026-07-27.json).
The clean kraken-brand CNG rerun is recorded separately in
[`m1-kraken-brand-cng-linux-2026-07-27.json`](../spikes/expo-prebuild/evidence/m1-kraken-brand-cng-linux-2026-07-27.json).

- package shape, exact local digest/source pin, epoch/version, and ten fixture
  classes: **PASS**;
- strict TypeScript and host artifact/pairing/push/reconcile/binding-isolation
  models: **PASS** (6 tests / 22 assertions);
- locked Rust 1.96.1 host conformance for strict Ed25519/ZIP-215 rejection,
  all-zero-rejecting X25519, exact BLAKE2b Noise XX/IK messages/transcripts/
  remote statics/payloads, five-word SAS, and route ChaChaPoly ciphertext/AAD
  including tamper rejection, plus a generated-fixture JNI primitive self-test:
  **PASS** (7 tests); test-only raw split is not an approved production
  transport-state design;
- Expo SDK dependency/config health: **PASS** (20/20 Expo Doctor);
- Android Rust/JNI cross-compilation and release packaging: **PASS** for
  arm64-v8a and x86_64 build wiring only; both APK-contained ELFs expose only
  the redacted probe entry point, use RELRO/BIND_NOW/non-executable stacks, and
  depend only on `libc.so`/`libdl.so`;
- Android API 36 x86_64 emulator runtime for the exact redacted
  JavaScript→Kotlin→JNI→Rust primitive probe: **PASS**; software-only emulator,
  userdebug/test-keys, and not physical/minimum-API evidence;
- Apple podspec/module metadata and clean-generated project inputs: present, but
  CocoaPods/Xcode discovery, parsing, compilation, and runtime linkage:
  **BLOCKED**;
- same-host clean committed CNG generation: **PASS** (two unnormalized runs,
  107 generated paths, current brand-inclusive digest `239a5dacc29a6862bed3e349460462b1a03feebc78a3c9db9e0241f4cc071d07`
  at source commit `4f2dca197d91266f55a9baef3018b70113031026`);
- Android API 36 baseline release wiring: **PASS** for APK compile/install/
  cold-launch and local Kotlin module linkage on one locked verified-boot
  physical device;
- hardened reduced-permission Android release: **PASS** for build/metadata/
  non-debuggable/signature/permission assertions, but physical install of this
  exact APK is **BLOCKED** after the device disconnected;
- signing is non-production and no mandatory security behavior passed on a
  device;
- Android minimum API 30 and all crypto/vault/camera/push/lifecycle device
  evidence: **BLOCKED**;
- iOS build/device evidence: **BLOCKED** off macOS; and
- every mandatory platform runtime crypto/Noise/vault/camera/lifecycle/push/
  device probe: **BLOCKED**; host/build parity is explicitly not a substitute.

## Native/platform acceptance matrix

Each supported iOS and Android minimum/target combination must still demonstrate:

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
