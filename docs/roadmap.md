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

## Current milestone: Bridge v1 documentation foundation

Status: **normative docs updated; no executable Bridge client or Bridge
server work has started in this repository**.

Acceptance criteria:

- public README and policies truthfully describe repository status under the
  Bridge model, including that the historical spike is inactive research
  evidence;
- self-hosted/custom-URL, single-tenant, no-central-account,
  desktop-authoritative, and TLS/WSS-not-further-E2EE boundaries are
  documented;
- pairing/enrollment, credential (token), threat, ordered event/error, and
  protocol governance contracts describe the Bridge model normatively enough
  to test;
- the future `@mkrate/bridge-protocol` package is named as the canonical
  channel without claiming it is published or consumed;
- Expo versus bare React Native and all native dependency choices remain
  open, informed by — but not blocked on — historical Expo/React Native
  evidence gathered under the retired design;
- proposed source boundaries and later gates are documented without
  scaffolding;
- Apache-2.0 license and upstream/trademark-safe attribution are present; and
- local Markdown/link/whitespace and misleading-claim checks pass.

## Next: Bridge protocol and connector foundations (separate approval)

Not started. Requires:

- a canonical Bridge protocol repository defining control schemas, token
  issuance/rotation/revocation semantics, ordered event envelopes, and
  conformance fixtures;
- a pinned, version-matched `@mkrate/bridge-protocol` distribution channel;
  and
- a minimal desktop-side Bridge connector proven against a local, self-hosted
  Bridge before any mobile client work claims protocol conformance.

## Next: minimal mobile client bootstrap (separate approval)

Only after the protocol/connector foundation above:

- create the React Native project and deterministic toolchain;
- implement dependency-injected platform boundaries and fake-data
  navigation;
- implement secure per-binding token storage and a Bridge/desktop registry;
- consume (do not copy) the pinned `@mkrate/bridge-protocol` artifact; and
- run canonical protocol fixtures on iOS and Android.

Exit gate: clean builds/tests, no live Bridge dependency for build/test, fixture
parity, no secrets in logs/storage, and two bindings remain isolated.

## Next: enrollment and connection vertical slice

- Bridge URL entry with TLS validation and the mobile connection-state model
  (see [pairing.md](pairing.md));
- leased QR and manual enrollment UI;
- explicit desktop approval and atomic token issuance/installation;
- timeout, rejection, partial-failure, reinstall, and binding-specific
  revocation; and
- authenticated Bridge stream lifecycle with bounded reconnect.

Exit gate: negative fixtures and end-to-end tests prove no cross-desktop or
cross-deployment authority, no enrollment after lease closure, and no
half-installed usable binding.

## Next: faithful sessions and requests

- Bridge/desktop registry and ordered event replica;
- all required message/progress/subagent/tool/provider/backend/session/interrupted
  and request-delivery event kinds;
- dedupe, gap detection, replay, snapshot/resync, conflict fail-closed
  behavior;
- idempotent request outbox; and
- connectivity banner separated from persisted failures.

Exit gate: a provider event such as `usage limit has been reached`, tool/backend
failures, interrupted turns, and subagent links remain visible and ordered
across restart/reconnect; no uncertain request becomes false success.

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
behavior); it does not establish any Bridge-token, TLS, or enrollment
conformance, which remain **not started**.
