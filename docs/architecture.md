# Architecture

## Status

This is the target architecture for a future production React Native client
connecting to a **self-hosted Mkrate Bridge**. The platform-independent
lifecycle and policy layer now exists as the fresh
[`packages/client-core`](../packages/client-core/README.md) module; it is not a
React Native application and ships no WSS, platform secure-vault, or database
adapter. It replaces none of those deferred platform boundaries. The earlier
opaque end-to-end-encrypted relay design (Noise handshakes, per-binding
Ed25519/X25519 keys, five-word SAS comparison) remains superseded. A disposable
native-runtime evidence lab under `spikes/expo-prebuild` was built against that
retired design and does not change the authority model below.

## Product boundary

Mkrate Mobile is a **thin remote client**. It presents and submits user
intent, but an independently operated Mkrate Desktop instance owns and
executes the session. The desktop is authoritative for:

- session state and the ordered user-visible event log;
- model/provider execution and usage-limit responses;
- tools, skills, sources, credentials, and local files;
- authorization decisions and mobile-device revocation; and
- snapshots, replay, and conflict resolution.

The mobile device owns local presentation state, connection cursors, and one
secure binding per paired desktop instance. It MUST NOT become an alternative
session authority or copy desktop source credentials.

## Self-hosted Bridge model

There is no central Mkrate account, tenant directory, or Mkrate-operated
cloud service. Instead, anyone can run their own **Bridge** — a small
self-hosted server (Docker/Compose) — reachable at a **custom URL** they
control (their own domain, reverse proxy, and TLS certificate).

- A Bridge deployment is **single-tenant**: it belongs to, and is trusted by,
  the person or organization who runs it.
- TLS/WSS is mandatory for every connection to a Bridge. The Bridge process
  may see plaintext application data in transit (it is not an opaque
  end-to-end-encrypted routing box), but it MUST NOT persist or log session,
  tool, or file payload content. Bridge-side logging is metadata-only
  (timestamps, binding identity, action type such as enroll/approve/reject/
  rotate/revoke/connect/disconnect).
- Desktop and mobile both connect **outbound** to the Bridge URL configured
  by the user. Mobile enters or scans this URL; there is no discovery
  service.
- A Bridge deployment MAY host more than one connected Desktop instance for
  the same owner (e.g., a home PC and a work PC), each independently
  authoritative for its own sessions.

This is a deliberate simplification from the earlier opaque-relay design:
because the user chooses to trust their own Bridge, the client no longer
needs a client-side cryptographic handshake to withhold plaintext from it.
See [the threat model](threat-model.md) for the accepted trust trade-off.

## Multi-desktop and multi-deployment namespacing

Multiple independent PCs, and multiple independent Bridge deployments (e.g.,
a home server and a work server), are a first-day requirement. Every stored
record, connection, cache key, notification route, deep link, and event
identity MUST be namespaced by:

```text
(deploymentId, instanceId, bindingId)
```

- `deploymentId` is a stable identifier issued by a Bridge deployment the
  first time it runs, used to detect when a custom URL now points at a
  different or rebuilt deployment (see the connection-state model in
  [pairing.md](pairing.md)).
- `instanceId` identifies one connected Desktop application instance within
  that deployment.
- `bindingId` identifies one mobile-installation-to-desktop-instance pairing
  within that deployment and desktop instance.

A mobile installation additionally has its own local `deviceId` (see
[credentials.md](credentials.md)). A binding grants access only to its named
desktop instance on its named Bridge deployment. Pairing with a home PC never
grants authority over a work PC, even if both are reached through the same
phone or the same Bridge deployment. UI MUST always expose the owning Bridge
deployment and desktop instance, and prevent cross-desktop or
cross-deployment data merges that erase provenance.

## Planned components

1. **React Native shell** — navigation, accessibility, local presentation, and
   platform lifecycle integration. Expo versus bare is deliberately open.
2. **Bridge registry** — non-secret metadata for known Bridge URLs, their
   `deploymentId`, and the desktop instances reachable through each.
3. **Secure binding store** — platform-secured, Bridge-issued opaque tokens,
   isolated per binding.
4. **Protocol adapter** — consumes a pinned canonical Bridge protocol
   artifact (`@mkrate/bridge-protocol`, currently vendored as the exact
   `vendor/mkrate-bridge-protocol-1.0.1.tgz` vertical-slice artifact); it
   does not reproduce schemas or encoders locally.
5. **Bridge session transport** — a WSS connection to the configured Bridge
   URL, authenticated with the stored per-binding token.
6. **Event replica** — a read-optimized, desktop-derived ordered timeline
   with cursors, gap detection, replay, and resync. It is not session
   authority.
7. **Command outbox** — idempotent request delivery tracking scoped to one
   desktop instance/session.
8. **Pairing surface** — QR/manual lookup, explicit desktop approval, and
   binding/token installation.
9. **Connectivity/push adapter** — wakeup and availability hints only; push
   MUST NOT carry plaintext session content or become authoritative delivery
   proof.

## Bridge boundary

The Bridge performs admission, enrollment/pairing coordination, presence, and
byte routing between one desktop instance and its paired mobile bindings
within its own deployment. It MUST NOT:

- persist or log session/tool/file payload content;
- execute models or tools;
- store authoritative sessions/files/source credentials;
- synthesize user-visible success or failure events; or
- grant a binding access to a desktop instance outside its own deployment.

The Bridge MAY store, in a local database it owns, non-secret registry
metadata (desktop instance identities, binding metadata, hashed token
verifiers, expiry/rotation state) and metadata-only audit log entries.

## No hosted backend

There is no Mkrate-operated application backend or cloud session store. Each
Bridge deployment is independently operated by its owner, and each desktop
instance behind it is independently authoritative and may be offline. A
Bridge outage reduces connectivity but must not transfer authority to the
Bridge or the mobile client.

## Current and future source boundaries

The current production-oriented code is deliberately one platform-independent
package:

```text
packages/client-core/
├── src/core.ts           # lifecycle orchestration, correlation, deadlines
├── src/state-machine.ts  # pure fail-closed reducer
├── src/storage.ts        # vault and replica interfaces only
├── src/logger.ts         # closed metadata event union
├── scripts/              # artifact/conformance byte binding
└── tests/                # test-only fakes and adversarial coverage
```

A future `apps/mobile` React Native shell will compose this core with selected
platform WSS/TLS, Keychain/Keystore, database, lifecycle, camera, and push
adapters. Test-only memory adapters are not exported. Boundaries keep pure
state and policy testable independently while production token protection and
replica durability remain platform-owned evidence gates.

## Explicitly deferred

- Expo managed/prebuild versus bare React Native;
- package names, application IDs, signing teams, and store listings;
- concrete secure storage, camera, WebSocket/background, and push libraries;
- notification provider and payload design;
- local database technology and retention limits; and
- publication/distribution channel beyond the current vendored canonical
  Bridge protocol artifact.

These are decisions, not implementation gaps to fill implicitly.
