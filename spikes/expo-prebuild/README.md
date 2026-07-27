# Mkrate M1 Expo Prebuild Spike

This directory is a disposable native evidence lab. It is **not** the production Mkrate mobile app and must not be used to claim beta, release, cryptographic, secure-vault, push, or device readiness.

## Pinned baseline

- Expo SDK `57.0.8`
- React Native `0.86.0`
- React `19.2.3`
- Bun `1.3.14`
- Rust/Cargo `1.96.1`
- exploratory floors: iOS 17 and Android 11 / API 30
- compile/target Android SDK 36
- local prepublication `@mkrate/relay-protocol@0.1.1` artifact from relay commit `3a6982b302a58766e3aacd2cccfb6aa9a30a6003`

The protocol pin is recorded in `protocol-artifact.lock.json`. The vendored `.tgz` is an exact immutable artifact, not copied source and not approved npm provenance. Expo template attribution is retained in `EXPO_TEMPLATE_LICENSE` and the local module template attribution in `EXPO_MODULE_TEMPLATE_LICENSE`; Mkrate changes remain Apache-2.0 under the repository license.

## Invariants

- Desktop is authoritative for sessions, execution, event history, files, credentials, replay, and revocation.
- Relay remains opaque and non-queueing.
- Mobile stores no authoritative session replica and exposes no secret bytes or Noise state to JavaScript.
- No offline command queue; delivery is successful only after desktop acknowledgment.
- Push is a content-free wake hint, never authority.
- Unknown versions, gaps, stale state, malformed input, and missing evidence fail closed.
- Expo Go, web, debug-only behavior, JavaScript crypto, or mocks cannot satisfy native security probes.
- Generated `ios/` and `android/` projects are disposable and untracked; native changes belong in app config, config plugins, or the local Expo module.

## Commands

Run with exact Bun 1.3.14 first on `PATH`:

```bash
bun install --frozen-lockfile
bun run verify
bun run prebuild:compare       # requires clean committed source
bun run native:release:android # exits BLOCKED when SDK/device evidence is absent
bun run native:release:ios     # exits BLOCKED off macOS
```

`verify` covers package integrity, protocol epoch/version and ten fixture classes, locked Rust formatting/tests/Clippy, strict TypeScript, host probe tests, dependency alignment, and Expo Doctor. It does not compile or link the Rust core into native release binaries.

## Current evidence boundary

The clean post-commit record is
[`evidence/m1-native-core-linux-2026-07-27.json`](evidence/m1-native-core-linux-2026-07-27.json).

Host tests currently prove only:

- canonical artifact import and exact tarball/fixture/source pins;
- strict manual and QR parsing through relay-owned contracts;
- a content-free push wake-hint contract;
- foreground reconnect/reconcile and ordered-gap behavior;
- desktop-authoritative delivery acknowledgment;
- no offline command queue;
- namespace separation across two desktops for one device;
- host-compiled Rust strict Ed25519 signing/verification and strict ZIP-215 rejection;
- X25519 fixture public-key parity and fail-closed all-zero shared-secret rejection;
- exact BLAKE2b Noise XX/IK message, transcript, remote-static, payload, and five-word SAS parity.

The Rust core is application-owned feasibility code with no JavaScript API, but it is not yet linked through Swift/Kotlin and is not audited or production approved. Route transport ciphertext/AAD host parity now passes through test-only zeroized split keys; opaque production transport state, native handle lifetime, release-mode platform compilation, secure vaults, and device lifecycle evidence remain `BLOCKED`. The local Swift/Kotlin module therefore continues to report crypto/Noise and secure-vault probes as `BLOCKED`.

## Current Linux / Android evidence

A checksum-verified Android command-line toolset and isolated user-local SDK now provide platform/build-tools 36, NDK 27.1.12297006, CMake 3.22.1, and JDK 17. A baseline release APK compiled, installed, and cold-launched on a locked verified-boot Samsung API 36 physical device; the Kotlin module linked and returned intentionally blocked security capabilities. A later hardened APK reduced permissions to Internet plus the app-private dynamic-receiver permission and passed release artifact assertions, but the phone disconnected before that exact APK could be installed. Both APKs use non-production debug signing.

This is release-wiring evidence only. Minimum API 30, crypto/vault/camera/push/background behavior, reinstall/backup, production signing, and binary reproducibility remain BLOCKED. iOS pods/Xcode/signing/Keychain/APNs/camera/device evidence still requires macOS and devices.
