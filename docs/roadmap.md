# Milestones and acceptance criteria

## Architecture reset (2026-07-28)

The product direction changed from an opaque end-to-end-encrypted relay
(Noise/Ed25519/X25519/SAS) to a **trusted self-hosted Bridge** (custom URL,
single-tenant, TLS/WSS, explicit desktop approval, Bridge-issued opaque
tokens). This reset supersedes the milestone numbering and evidence claims
that existed under the old design. The `spikes/expo-prebuild` lab described
in earlier milestones was built against the retired design; it remains in
Git as historical Expo/React Native native-runtime evidence only (see
[the runtime decision brief](decisions/react-native-runtime.md)) and is not
being extended toward Bridge v1.

## Completed foundation: Wave C production client-core

Status: **scoped host PASS; production platform work remains blocked**.

The fresh [`packages/client-core`](../packages/client-core/README.md) module is
separate from both disposable spikes and now provides:

- explicit reducer transitions, connection and operation epochs, and
  single-flight lifecycle operations;
- exact authenticated tuple gating including canonical origin and device;
- full request/command/subscription/timeline correlation with duplicate-ID
  rejection that never replaces an in-flight promise;
- async-vault race fencing, deadlines, bounded reconnect, and terminal close
  semantics;
- tuple-scoped durable vault and replica interfaces, durable-before-ack token
  rotation, and durable local cleanup before revoke settles;
- terminal `resync-required` until a replacement snapshot transaction commits;
- closed metadata-only logging with payload/token canary tests; and
- byte binding of every installed protocol package file to the approved 1.0.1
  tarball plus canonical checksum, fixture, hash, QR, and parser verification.

Exact Bun 1.3.14 host verification passes. This milestone does **not** provide
or prove a Keychain/Keystore implementation, database, real TLS/WSS transport,
React Native application, background behavior, iOS/Android conformance,
published protocol provenance, or beta readiness.

## Current: Wave D real headless interoperability E2E

Status: **Mobile driver and focused host gates implemented; integrated
Bridge/Desktop/Mobile run and independent review still pending**.

Mobile now has a closed-NDJSON driver over the production client core, a real
Node WSS adapter with explicit test-CA/hostname verification, and explicitly
test-only subprocess-persistent vault/replica files. The driver also has
private restart-fenced same-ID send-message reconciliation, distinct sticky
`resync-required` reporting cleared only through atomic replica replacement,
and restart-persistent withheld rotation acknowledgements whose release is
gated on a newly authenticated core connection. Its control output exposes no
IDs or application payload. This does not satisfy the Wave D exit gate until
the shared cross-repository failure matrix passes.

- compose the actual Bridge, Desktop connector/runtime, and new client core over
  real WSS with a local trusted test CA; never disable certificate validation;
- use test-only subprocess-persistent vault and replica adapters so restart,
  lost-ack, rotation, revoke, and resync behavior is real rather than mocked;
- cover enrollment, approval, auth, list/snapshot/subscribe, send/cancel,
  reconnect, Desktop/Bridge restart, offline gap, rotation, and revoke;
- prove tokens and application-payload canaries are absent from Bridge database,
  logs, metrics, and evidence; and
- bind evidence to exact repository commits, Bun toolchains, and protocol
  artifact digest without recording secrets.

Exit gate: Desktop-authoritative outcomes survive the required failure matrix,
all three repositories pass their own gates, and an independent review accepts
the evidence. This does not substitute for native secure-storage or device
conformance.

## Next: platform mobile client bootstrap

After Wave D:

- choose React Native/Expo composition and deterministic native toolchain;
- implement and independently probe platform secure per-binding token storage,
  non-backup/reinstall behavior, and atomic compare-and-swap semantics;
- implement the real platform WSS/TLS and transactional replica adapters;
- add Bridge URL, pairing, desktop registry, session, and request UI using the
  shared Mkrate visual language; and
- run canonical fixture classes and lifecycle failures on supported iOS and
  Android targets.

Exit gate: clean native builds/tests, fixture parity, trusted TLS behavior, no
secrets in logs/ordinary storage, and isolation across at least two bindings on
different tuples.

## Next: background and push readiness

- platform lifecycle/background transport policy;
- push as content-free wakeup hint;
- stale/duplicate/missing push handling and reconnect limits;
- privacy declarations and user controls; and
- battery/network/resource tests.

Exit gate: push is neither authority nor delivery proof, and app termination
or Bridge outage cannot corrupt timeline or binding state.

## Next: beta readiness

- full [conformance gate](conformance.md) and device matrix pass;
- security/privacy/accessibility review and private reporting channel live;
- token rotation/deletion/revocation/reinstall tests pass;
- dependency SBOM/license/NOTICE and build provenance complete;
- recovery/support documentation accurately reflects non-recoverable tokens;
- release identifiers, signing, package publication, and store distribution
  approved separately; Bridge deployment remains a self-hosting decision made
  by each user, never a Mkrate-operated service.

No Mkrate-hosted Bridge, published packages, or store availability are
assumed by any milestone and require independent evidence and approval.

## Historical: superseded relay-era evidence

The following was recorded against the retired opaque-relay/Noise design and
is preserved here only as an honest historical record; none of it satisfies
any Bridge v1 milestone above:

- a canonical `@mkrate/relay-protocol` package shape, ten-class Noise/SAS
  fixtures, and a staged (never executed) OIDC publication workflow in the
  separate `mkrate-relay` repository;
- an application-owned Rust host primitive core with Noise XX/IK and
  five-word SAS vectors, cross-compiled into an Android JNI bridge, passing
  on an API 36 x86_64 emulator (physical/arm64 and Apple linkage remained
  blocked);
- two-run same-host clean CNG source-tree determinism for the
  `spikes/expo-prebuild` lab; and
- one Android API 36 baseline release APK compiled, installed, cold-launched,
  and linked to the local Kotlin boundary, plus a later hardened
  reduced-permission build (build/metadata assertions only; physical install
  of that exact build was interrupted by a device disconnect).

This evidence may still inform the open Expo-versus-bare-React-Native runtime
decision (native module autolinking, CNG determinism, host toolchain
behavior); it establishes no Bridge-token, TLS, or enrollment conformance.
Host client-core policy now has separate Wave C evidence, while native vault,
real TLS/WSS, UI enrollment, and device conformance remain **not started**.
