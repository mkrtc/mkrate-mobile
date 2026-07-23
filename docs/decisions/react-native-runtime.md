# Decision brief: Expo versus bare React Native

- **Status:** Open — intentionally undecided
- **Decision owner:** Future mobile architecture review
- **Decision timing:** Before app bootstrap

## Context

Mkrate Mobile requires security- and lifecycle-sensitive native capabilities.
Choosing Expo, Expo prebuild/development builds, or bare React Native based only
on bootstrap speed would create avoidable migration risk. No option is selected
by this foundation.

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

## Consequence while open

Do not generate an Expo or bare React Native scaffold, install dependencies,
select native libraries, create store identifiers, or publish packages. The
[protocol distribution prerequisite](../protocol-governance.md) is independently
blocking even after this runtime decision closes.
