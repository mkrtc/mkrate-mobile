# Architecture

## Status

This remains the target architecture for a future production React Native
client. A disposable M1 Expo prebuild evidence lab is implemented under
`spikes/expo-prebuild`; it is not the production runtime, session client, or
service and does not change the authority model below.

## Product boundary

Mkrate Mobile is a **thin remote client**. It presents and submits user intent,
but an independently operated Mkrate Desktop instance owns and executes the
session. The desktop is authoritative for:

- session state and the ordered user-visible event log;
- model/provider execution and usage-limit responses;
- tools, skills, sources, credentials, and local files;
- authorization decisions and mobile-device revocation; and
- snapshots, replay, and conflict resolution.

The mobile device owns local presentation state, connection cursors, and one
secure binding identity per paired desktop. It MUST NOT become an alternative
session authority or copy desktop source credentials.

## Multi-desktop model

Multiple independent PCs are a first-day requirement, not a later migration.
Every stored record, connection, cache key, notification route, deep link, and
event identity MUST be namespaced by stable `desktopInstanceId`.

A conceptual binding is:

```text
(deviceId, desktopInstanceId, bindingId)
```

A binding grants access only to its named desktop. Pairing with a home PC never
grants authority over a work PC, even if both use the same phone, relay endpoint,
or human. UI MUST always expose the owning desktop and prevent cross-PC data
merges that erase provenance.

## Planned components

1. **React Native shell** — navigation, accessibility, local presentation, and
   platform lifecycle integration. Expo versus bare is deliberately open.
2. **Desktop registry** — non-secret metadata for independent desktop bindings,
   keyed by `desktopInstanceId`.
3. **Secure binding store** — platform-secured Ed25519, X25519, and relay
   credentials, isolated per binding.
4. **Protocol adapter** — consumes a pinned canonical relay protocol artifact;
   it does not reproduce schemas or encoders locally.
5. **E2EE session transport** — planned Noise handshake and encrypted streams
   above WSS.
6. **Event replica** — a read-optimized, desktop-derived ordered timeline with
   cursors, gap detection, replay, and resync. It is not session authority.
7. **Command outbox** — idempotent request delivery tracking scoped to one
   desktop/session.
8. **Pairing surface** — QR/manual lookup, explicit desktop approval, SAS, and
   binding installation.
9. **Connectivity/push adapter** — wakeup and availability hints only; push MUST
   NOT carry plaintext session content or become authoritative delivery proof.

## Relay boundary

A future `relay.mkrate.ru` is planned as an opaque relay. This repository does
not claim it is deployed. Desktop and mobile connect outbound over WSS and add
E2EE above transport security. The relay may perform admission, presence,
pairing coordination, and byte routing, but MUST NOT:

- decrypt session payloads;
- execute models or tools;
- store authoritative sessions/files/source credentials; or
- synthesize user-visible success or failure events.

## No hosted backend

There is no hosted Craft/Mkrate application backend in this architecture. Each
desktop is independently authoritative and may be offline. A relay outage
reduces connectivity but must not transfer authority to relay or mobile.

## Proposed future source tree

The tree below is a proposal, not generated code:

```text
mkrate-mobile/
├── apps/mobile/
│   ├── src/app/                 # composition and navigation
│   ├── src/features/pairing/    # pairing UX/state machine
│   ├── src/features/desktops/   # multi-PC selection and status
│   ├── src/features/sessions/   # session list and timeline UI
│   ├── src/features/requests/   # command outbox/delivery outcomes
│   ├── src/platform/            # secure store, camera, push, lifecycle
│   └── src/testing/             # fixtures and test adapters
├── packages/client-core/
│   ├── bindings/                # binding lifecycle interfaces
│   ├── events/                  # ordered replica/cursor logic
│   ├── transport/               # protocol adapter and stream lifecycle
│   └── policy/                  # fail-closed invariants
├── tests/conformance/           # canonical protocol/Noise fixture runner
└── docs/
```

Boundaries SHOULD keep pure event/binding logic testable independently of React
Native while platform keys remain non-exportable when the OS supports it.

## Explicitly deferred

- Expo managed/prebuild versus bare React Native;
- package names, application IDs, signing teams, and store listings;
- concrete crypto, secure storage, camera, WebSocket/background, and push
  libraries;
- notification provider and payload design;
- local database technology and retention limits; and
- distribution of the canonical relay protocol artifact.

These are decisions, not implementation gaps to fill implicitly.
