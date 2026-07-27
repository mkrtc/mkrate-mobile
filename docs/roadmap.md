# Milestones and acceptance criteria

## Current milestone: M1 native evidence lab

Status: **implementation in progress; disposable spike only, no production app**.

The documentation foundation is complete. The approved `spikes/expo-prebuild`
lab now pins Expo SDK 57 / React Native 0.86, consumes the clean local canonical
protocol artifact, clean-generates both native projects, and passes host/config
checks. Android autolinking/compilation is proven; Apple linkage remains blocked.
This does not unlock M2.

Acceptance criteria:

- public README and policies truthfully describe repository status;
- thin-client, multi-desktop, desktop-authoritative, no-hosted-backend, and opaque
  E2EE relay boundaries are documented;
- pairing, credential, threat, ordered event/error, and protocol governance
  contracts are normative enough to test;
- Expo versus bare React Native and all native dependency choices remain open;
- proposed source boundaries and later gates are documented without scaffolding;
- Apache-2.0 license and upstream/trademark-safe attribution are present; and
- local Markdown/link/whitespace and misleading-claim checks pass.

## M1: prerequisite decisions and native spikes (approved, in progress)

Completed or partially completed:

- canonical relay package shape, ten-class fixtures, reproducible pack, and
  secure future OIDC/staged-publication path implemented in `mkrate-relay`;
- exact prepublication artifact pin consumed by the lab without copied schemas;
- Expo prebuild/CNG selected as the provisional candidate, with generated native
  projects disposable and ignored;
- exploratory iOS 17 / Android 11/API 30 floors and no-telemetry M1 policy;
- strict host models for pairing input, content-free push, ordered reconcile,
  desktop acknowledgment, no offline queue, and two-desktop namespace isolation;
- application-owned Rust host primitives/Noise vectors pass canonical tests;
- Android native module autolinking plus arm64/x86_64 Rust JNI release packaging
  and ELF hardening checks pass; the redacted primitive probe also passes on an
  API 36 x86_64 emulator, while physical/arm64 runtime and Apple linkage remain
  blocked;
- two-run same-host clean CNG source-tree determinism proven; and
- one Android API 36 baseline release APK compiled, installed, cold-launched,
  and linked the local Kotlin boundary; the current hardened reduced-permission
  APK passes build assertions but still needs physical installation (wiring
  only, debug-signed).

Still required:


- approve a pinned canonical relay protocol distribution channel;
- complete Expo/prebuild versus bare React Native decision with native spikes;
- define supported iOS/Android versions and accessibility baseline;
- choose secure storage, crypto/Noise, camera/QR, background transport, local
  persistence, and push approach through security/platform review;
- publish a private vulnerability intake channel; and
- define privacy, telemetry/crash reporting, content retention, and build
  provenance policies.

Exit gate: documented evidence, threat-model update, licenses/notices reviewed,
public protocol publication/provenance, clean-generation comparison on supported
hosts, and mandatory iOS/Android native release/device fixture evidence. M2 stays
blocked while any mandatory item is `BLOCKED`.

## M2: minimal client bootstrap (separate approval)

Only after M1:

- create the React Native project and deterministic toolchain;
- implement dependency-injected platform boundaries and fake-data navigation;
- implement secure per-binding identity storage and desktop registry;
- consume (do not copy) the pinned protocol artifact; and
- run canonical protocol/Noise fixtures on iOS and Android.

Exit gate: clean builds/tests, no production relay requirement, fixture parity,
no secrets in logs/storage, and two bindings remain cryptographically isolated.

## M3: pairing and connection vertical slice

- leased QR and manual pairing UI;
- explicit desktop approval and five-word SAS path;
- atomic install, timeout, rejection, mismatch, partial failure, reinstall, and
  binding-specific revocation;
- authenticated E2EE stream lifecycle with bounded reconnect; and
- clear desktop identity and offline/revoked states.

Exit gate: negative fixtures and end-to-end tests prove no cross-PC authority,
no pairing after lease closure, and no half-installed usable binding.

## M4: faithful sessions and requests

- desktop/session registry and ordered event replica;
- all required message/progress/subagent/tool/provider/backend/session/interrupted
  and request-delivery event kinds;
- dedupe, gap detection, replay, snapshot/resync, conflict fail-closed behavior;
- idempotent request outbox; and
- connectivity banner separated from persisted failures.

Exit gate: a provider event such as `usage limit has been reached`, tool/backend
failures, interrupted turns, and subagent links remain visible and ordered across
restart/reconnect; no uncertain request becomes false success.

## M5: background and push readiness

- platform lifecycle/background transport policy;
- push as content-free wakeup hint unless a separately reviewed E2EE payload
  design exists;
- stale/duplicate/missing push handling and reconnect limits;
- privacy declarations and user controls; and
- battery/network/resource tests.

Exit gate: push is neither authority nor delivery proof, and app termination or
relay outage cannot corrupt timeline or binding state.

## M6: beta readiness

- full [conformance gate](conformance.md) and device matrix pass;
- security/privacy/accessibility review and private reporting channel live;
- credential rotation/deletion/revocation/reinstall tests pass;
- dependency SBOM/license/NOTICE and build provenance complete;
- recovery/support documentation accurately reflects non-recoverable bindings;
- release identifiers, signing, package publication, relay deployment, and store
  distribution approved separately.

A deployed `relay.mkrate.ru`, published packages, and store availability are not
assumed by any milestone and require independent evidence and approval.

## Explicitly outside the current M1 lab

Production app/navigation/session scaffold, production crypto/vault selection,
secret-bearing JavaScript APIs, production store/signing identifiers, real push
credentials, package publication, remote push, relay deployment, and store
release. The lab dashboard is evidence UI only.
