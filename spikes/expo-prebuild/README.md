# Mkrate M1 Expo Prebuild Spike

This directory is a disposable native evidence lab. It is **not** the production Mkrate mobile app and must not be used to claim beta, release, cryptographic, secure-vault, push, or device readiness.

## Pinned baseline

- Expo SDK `57.0.8`
- React Native `0.86.0`
- React `19.2.3`
- Bun `1.3.14`
- Rust/Cargo `1.96.1`; Android targets `aarch64-linux-android` and `x86_64-linux-android`
- Android NDK `27.1.12297006`; packaged ABIs `arm64-v8a` and `x86_64`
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

`verify` covers package integrity, protocol epoch/version and ten fixture classes, locked Rust workspace formatting/tests/Clippy, strict TypeScript, host probe tests, dependency alignment, and Expo Doctor. `native:release:android` additionally cross-compiles and packages the Rust JNI bridge.

### Product UI prototype entry

The default `index.ts` / `App.tsx` path remains the technical evidence dashboard. The independently reviewed screen-by-screen product visual prototype uses `prototype-index.ts` as a separate Metro entry graph; build it explicitly with `ENTRY_FILE=prototype-index.ts` and `EXPO_PUBLIC_MKRATE_UI_PROTOTYPE=1`. Prototype APK bundle checks must reject evidence/native-security strings. The prototype is not an M2 scaffold and makes no completed-pairing, credential, or release-readiness claim.

Screen 1 is the system-theme-aware desktop connection entry. Screen 2 uses `expo-camera` only for QR recognition, requests no microphone/media/storage permission, passes scanned strings directly to the canonical relay parser, returns only redacted UI outcomes, and unmounts the camera on result or Back. On a Samsung SM-S931B/API 36, the release prototype opened the physical camera, accepted a fresh canonical short-lived test QR, generically rejected a non-Mkrate QR, handled system Back inside the app, and released the camera. Screen 3 adds a single accessible manual-code input with presentation-only uppercase/auto-hyphen formatting; canonical relay parsing remains the sole validator and result state contains no code. The same physical device accepted `abcd2345` as `ABCD-2345`, generically rejected invalid input, preserved keyboard/system-Back behavior, and emitted no entered-code markers or app fatal errors in logcat. This is scoped QR/manual-input UI evidence only—not relay lookup, Noise pairing, desktop approval, SAS, vault, transport, iOS, or release evidence.

## Current evidence boundary

Clean post-commit records:

- [`evidence/m1-native-core-linux-2026-07-27.json`](evidence/m1-native-core-linux-2026-07-27.json) — host crypto/Noise feasibility;
- [`evidence/m1-android-rust-jni-build-linux-2026-07-27.json`](evidence/m1-android-rust-jni-build-linux-2026-07-27.json) — Android build/package/static artifact only;
- [`evidence/m1-android-rust-jni-runtime-emulator-2026-07-27.json`](evidence/m1-android-rust-jni-runtime-emulator-2026-07-27.json) — API 36 x86_64 emulator primitive runtime only.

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

The Rust core is application-owned feasibility code and is not audited or production approved. A tiny Android JNI bridge now cross-compiles for both supported 64-bit ABIs and returns only a redacted primitive self-test success code; canonical constants are generated from the verified relay artifact at build time. No key, message, signature, or Noise state crosses JNI or JavaScript. The redacted primitive probe executes successfully on an API 36 x86_64 emulator. Physical/arm64 execution, all Apple linkage, opaque Noise handles, secure vaults, and device lifecycle evidence remain `BLOCKED`. Route transport parity still uses test-only zeroized raw split keys and is not an approved production transport design.

## Current Linux / Android evidence

A checksum-verified Android command-line toolset and isolated user-local SDK now provide platform/build-tools 36, NDK 27.1.12297006, CMake 3.22.1, and JDK 17. A baseline release APK compiled, installed, and cold-launched on a locked verified-boot Samsung API 36 physical device; the Kotlin module linked and returned intentionally blocked security capabilities. A later hardened APK reduced permissions to Internet plus the app-private dynamic-receiver permission and passed release artifact assertions, but the phone disconnected before that exact APK could be installed. Both APKs use non-production debug signing.

The current build-only release APK is restricted to `arm64-v8a`/`x86_64`, is non-debuggable, retains only Internet plus the app-private receiver permission, and contains hardened Rust JNI ELFs with the expected export and only `libc.so`/`libdl.so` dependencies. The primitive probe now executes on a software-only API 36 x86_64 emulator, but this is not physical-device or arm64 evidence. The separate QR prototype adds Camera only and has scoped physical input/lifecycle evidence; it does not close broader camera privacy, pairing, background, or release gates. Minimum API 30, Android Noise/vault/push/background behavior, reinstall/backup, production signing, and binary reproducibility remain BLOCKED. iOS pods/Xcode/Rust linkage/signing/Keychain/APNs/camera/device evidence still requires macOS and devices.
