# Decision brief: Expo versus bare React Native

- **Status:** Historical Expo prebuild/CNG evidence exists from a superseded
  design; final decision still open under the current Bridge architecture
- **Decision owner:** Mobile architecture and security review
- **Decision timing:** After mandatory native release/device spikes against
  the current Bridge model, before production app bootstrap

## Context

Mkrate Mobile requires lifecycle-sensitive native capabilities (secure token
storage, camera/QR, background WebSocket, push) to talk to a self-hosted
Bridge. Choosing Expo, Expo prebuild/development builds, or bare React
Native based only on bootstrap speed would create avoidable migration risk.

The disposable `spikes/expo-prebuild` lab tested Expo SDK 57 / React Native
0.86 as a candidate, but it was built against the **superseded** opaque
end-to-end-encrypted relay design (Noise/Ed25519/X25519/SAS). That evidence
remains historically useful for the parts of this decision that are
runtime-shape questions independent of the retired cryptography — native
module autolinking, CNG determinism, host toolchain behavior — but it is not
a production runtime selection, and none of its Noise/SAS-specific fixture
work carries forward as a requirement for the Bridge model.

## Options to evaluate

1. Expo-managed capabilities where compatible custom native modules and
   release lifecycle are demonstrably sufficient.
2. Expo prebuild/development builds with controlled native modules and
   reproducible generated projects.
3. Bare React Native with direct native project ownership.

Hybrid labels are not evidence; the exact build/update/deployment model must
be part of the decision.

## Mandatory evaluation criteria

Each viable option must prove on supported iOS and Android versions:

- TLS/certificate validation behavior and required native networking APIs;
- CSPRNG behavior where needed, and maintainable audited dependencies;
- Keychain/Keystore secure storage for a single opaque Bridge-issued token,
  non-backup v1 behavior, access policy, hardware-backed fallback, rotation,
  deletion, reinstall, and background use;
- QR scanning/camera permissions plus manual-code accessibility fallback;
- foreground/background/suspend/terminate WebSocket behavior and OS limits;
- push token lifecycle, notification service constraints, content privacy,
  and content-free wakeup feasibility;
- ability to consume the pinned canonical `@mkrate/bridge-protocol` artifact
  without schema copy, once it exists;
- deterministic CI/release builds, native fixture execution, signing,
  upgrades, emergency security patches, and supply-chain provenance;
- debugging/crash-report redaction and no token exposure over the JS/native
  bridge; and
- maintenance burden, team expertise, build-service dependence, and credible
  exit/migration cost.

## Required spikes and evidence

The decision record must include small disposable spikes—not a product
scaffold—that demonstrate, against the current Bridge model:

1. secure creation/use/deletion of an opaque per-binding token;
2. reinstall/backup behavior on both platforms;
3. leased QR/manual enrollment input plumbing without implementing
   production enrollment;
4. suspend/terminate/reconnect and stale push wakeup behavior; and
5. CI reproducibility and dependency/license review.

Spikes must not invent protocol schemas or connect to a presumed live
Bridge; a Bridge exists only where a user has self-hosted one.

## Decision rule

Prefer the least-complex option that satisfies every security, lifecycle,
and release requirement with low migration risk. Bootstrap convenience is a
tiebreaker, not the primary criterion. If Expo requires unsupported native or
background behavior, choose bare React Native rather than carrying a
fragile escape hatch. If Expo prebuild proves all requirements and
reproducibility, do not choose bare solely for theoretical control.

## Historical evidence (2026-07-27, superseded relay design)

The retired-design lab recorded:

- exact Bun 1.3.14, Expo 57.0.8, React Native 0.86.0, and lockfile pins;
- exploratory iOS 17 and Android 11/API 30 floors with Android compile/target
  36;
- clean-generated, ignored `ios/` and `android/` projects, byte-stable across
  two committed-source runs;
- declarative config/plugin changes and an application-owned Swift/Kotlin
  boundary built for the retired Noise/vault design; Android autolinking plus
  arm64/x86_64 Rust JNI release packaging proven, with the redacted primitive
  probe running on an API 36 x86_64 emulator; physical/arm64 runtime and
  Apple linkage remained `BLOCKED`;
- exact local consumption of a `@mkrate/relay-protocol` artifact (superseded
  package name/design) without copied schemas; and
- Android API 36 baseline release APK compile/install/cold-launch with the
  Kotlin module linked, plus a later hardened reduced-permission release
  build with artifact assertions (non-production debug signing; physical
  install of that exact build was interrupted by a device disconnect).

This is package/host/static-generation/release-build scope only, and it was
gathered to validate Noise/vault/camera-SAS feasibility that the current
Bridge model no longer requires. What still transfers is narrower:
Expo/React Native native-module autolinking, CNG determinism, and Android
release-build wiring feasibility. Secure token storage, TLS handling,
enrollment UX, and Bridge protocol conformance all remain open questions to
be re-evaluated against the current model, not inherited from this evidence.

## Consequence while open

Do not turn the historical spike into production navigation/session UI,
select a production secure-storage stack, create production store/signing
identifiers, publish packages, or start client bootstrap based on this
decision brief alone. Choose bare React Native immediately if required
native behavior cannot be expressed reproducibly through committed
modules/plugins and clean CNG.
