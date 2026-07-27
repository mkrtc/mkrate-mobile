# Decision brief: Expo versus bare React Native

- **Status:** Provisional Expo prebuild/CNG candidate under M1 evidence; final decision open
- **Decision owner:** Mobile architecture and security review
- **Decision timing:** After mandatory native release/device spikes, before production app bootstrap

## Context

Mkrate Mobile requires security- and lifecycle-sensitive native capabilities.
Choosing Expo, Expo prebuild/development builds, or bare React Native based only
on bootstrap speed would create avoidable migration risk. The disposable
`spikes/expo-prebuild` lab now tests Expo SDK 57 / React Native 0.86 as the
preferred candidate, but this is not a production runtime selection.

## Options to evaluate

1. Expo-managed capabilities where compatible custom native modules and release
   lifecycle are demonstrably sufficient.
2. Expo prebuild/development builds with controlled native modules and reproducible
   generated projects.
3. Bare React Native with direct native project ownership.

Hybrid labels are not evidence; the exact build/update/deployment model must be
part of the decision.

## Mandatory evaluation criteria

Each viable option must prove on supported iOS and Android versions:

- canonical Noise/Ed25519/X25519 fixture parity and required native crypto APIs;
- CSPRNG, constant-time/native behavior, key import/export restrictions, and
  maintainable audited dependencies;
- Keychain/Keystore secure storage, non-backup v1 behavior, access policy,
  hardware-backed fallback, rotation, deletion, reinstall, and background use;
- QR scanning/camera permissions plus manual-code accessibility fallback;
- foreground/background/suspend/terminate WebSocket behavior and OS limits;
- push token lifecycle, notification service constraints, content privacy, and
  content-free wakeup feasibility;
- ability to consume the pinned canonical protocol artifact without schema copy;
- deterministic CI/release builds, native fixture execution, signing, upgrades,
  emergency security patches, and supply-chain provenance;
- debugging/crash-report redaction and no secret exposure over the JS/native
  bridge; and
- maintenance burden, team expertise, build-service dependence, and credible
  exit/migration cost.

## Required spikes and evidence

The decision record must include small disposable spikes—not a product scaffold—
that demonstrate:

1. canonical protocol/Noise fixtures in release-mode native builds;
2. creation/use/deletion of two isolated desktop binding keys;
3. reinstall/backup behavior on both platforms;
4. leased QR/manual pairing input plumbing without implementing production
   pairing;
5. suspend/terminate/reconnect and stale push wakeup behavior; and
6. CI reproducibility and dependency/license review.

Spikes must not invent protocol schemas or connect to a presumed live relay.

## Decision rule

Prefer the least-complex option that satisfies every security, lifecycle, fixture,
and release requirement with low migration risk. Bootstrap convenience is a
tiebreaker, not the primary criterion. If Expo requires unsupported native or
background behavior, choose bare React Native rather than carrying a fragile
escape hatch. If Expo prebuild proves all requirements and reproducibility, do
not choose bare solely for theoretical control.

## Current M1 evidence (2026-07-27)

The approved disposable lab provides:

- exact Bun 1.3.14, Expo 57.0.8, React Native 0.86.0, and lockfile pins;
- exploratory iOS 17 and Android 11/API 30 floors with Android compile/target 36;
- clean-generated, ignored `ios/` and `android/` projects;
- declarative config/plugin changes and an application-owned Swift/Kotlin
  security boundary; Android autolinking plus arm64/x86_64 Rust JNI release
  packaging is proven and the redacted primitive probe runs on an API 36 x86_64
  emulator; physical/arm64 runtime remains `BLOCKED`;
  the Apple podspec/module metadata is only an uncompiled input;
- exact local consumption of the clean relay artifact from commit
  `3a6982b302a58766e3aacd2cccfb6aa9a30a6003` (`0.1.1`) without copied schemas; and
- passing package, TypeScript, host model, dependency, Expo config, and Expo
  Doctor checks;
- byte-stable same-host clean generation across two committed-source runs; and
- Android API 36 baseline physical-device release APK compile/install/cold-
  launch with the Kotlin module linked, plus a later hardened reduced-permission
  release build with artifact assertions (non-production debug signing; exact
  hardened APK physical install still pending).

This evidence is package/host/static-generation/release-build scope only. The
Android Rust primitive bridge returns only a redacted result; its runtime,
opaque Noise state, secure vault, camera/SAS UX, lifecycle WebSocket, APNs/FCM,
physical-device behavior, and signed iOS/Android builds remain `BLOCKED`. The
candidate exposes no private material or Noise state through JNI or JavaScript
and deliberately keeps combined crypto/Noise and vault probes `BLOCKED`.

## Consequence while open

The disposable M1 lab may evolve only to collect the required evidence. Do not
turn it into production navigation/session UI, select a production crypto/vault
stack, create production store/signing identifiers, publish packages, or start
M2. Choose bare React Native immediately if required native behavior cannot be
expressed reproducibly through committed modules/plugins and clean CNG.
