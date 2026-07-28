# Mkrate Mobile

> [!IMPORTANT]
> **No production mobile application exists in this repository yet.** The
> executable [`spikes/bridge-v1-headless`](spikes/bridge-v1-headless/) package is
> a non-UI Trusted Bridge v1 client and deterministic wire-contract test harness;
> it is not a product scaffold, beta, published package, or deployed service.
> The separate Expo/Rust lab targets the retired encrypted-relay design and is
> historical evidence only.

Mkrate Mobile is the planned thin mobile client for independently
self-hosted **Mkrate Bridge** deployments. Anyone can run their own Bridge
(Docker/Compose, their own domain, reverse proxy, and TLS certificate) and
connect their own Mkrate Desktop instance(s) and phone(s) through it. Each
desktop remains the authoritative server for its own sessions, tools,
sources, files, and credentials. Neither the mobile client nor the Bridge
takes over that authority.

## Architecture reset (2026-07-28)

This repository previously described an opaque end-to-end-encrypted relay
with per-binding Noise handshakes, Ed25519/X25519 keys, and five-word SAS
comparison. **That design is superseded and is not being finished or
shipped.** The product direction is now a **trusted, self-hosted Bridge**:
single-tenant per deployment, no central Mkrate account or cloud, TLS/WSS for
transport, explicit desktop approval for every pairing, and Bridge-issued
opaque tokens instead of a client-side cryptographic handshake. See
[Architecture](docs/architecture.md) and [Threat model](docs/threat-model.md)
for the full model.

The executable [`spikes/bridge-v1-headless`](spikes/bridge-v1-headless/)
package consumes the exact vendored Bridge protocol artifact and exercises URL
policy, pairing, credential lifecycle, reconnect, restricted commands, and
timeline resync without a UI. It is the active integration evidence for the
Bridge wire contract, but remains disposable headless test code rather than the
production app.

The disposable [`spikes/expo-prebuild`](spikes/expo-prebuild/README.md) lab
was built against the old relay/Noise design. It remains in Git temporarily
as historical Expo/React Native native-runtime evidence — it is **not** the
active Bridge implementation, is not being extended toward the Bridge model,
and must not be read as normative for current work.

## Non-negotiable architecture

- Anyone can self-host their own Bridge and reach it at a **custom URL** they
  control. There is no central Mkrate account, tenant directory, or cloud
  service.
- A Bridge deployment is trusted by the person who runs it. TLS/WSS protects
  the network path; the Bridge process may see plaintext application data in
  transit, but it MUST NOT persist or log session, tool, or file payload
  content. Bridge audit logging is metadata-only (who/when/what action, never
  payload bytes).
- Mkrate Desktop remains authoritative for sessions, tools, sources, files,
  model execution, and source credentials.
- Multiple independent desktops are supported from day one. Every record,
  connection, and identifier is namespaced per Bridge deployment, per desktop
  instance, and per device binding.
- Mobile only becomes usable for a desktop after a one-time QR or manual code
  is presented and a human **explicitly approves** the request on that
  desktop. Only after approval does the Bridge issue a per-binding opaque
  token; it is stored solely in platform secure storage on the phone.
- Tokens have bounded lifetime and support rotation and revocation. A
  revoked, expired, or deployment-mismatched token must fail closed, never
  silently keep working.
- User-visible timeline failures (errors, provider limits, interruptions,
  subagent activity) remain ordered, durable, and visible; they must never
  disappear or be rewritten as success.

## Documentation

Start with the [documentation index](docs/README.md).

- [Architecture](docs/architecture.md)
- [Threat model](docs/threat-model.md)
- [Pairing and connection states](docs/pairing.md)
- [Credential lifecycle](docs/credentials.md)
- [Ordered chat/event contract](docs/event-contract.md)
- [Client conformance gate](docs/conformance.md)
- [Protocol consumption and governance](docs/protocol-governance.md)
- [Milestones and acceptance criteria](docs/roadmap.md)
- [Expo vs bare React Native decision brief](docs/decisions/react-native-runtime.md)
- [Brand subset](docs/assets/BRAND.md)

## Brand

Mkrate Mobile shares the Mkrate family visual identity. A documentation-only
brand subset (mark, wordmark, lockup, app-icon source, palette essentials)
lives in [docs/assets/](docs/assets/BRAND.md). The disposable spike still
carries non-production template assets; they are not approved app branding.
Canonical brand sources live in the Mkrate Desktop repository under
`docs/brand/`.

## Scope of the current phase

The normative docs in this repository now describe the trusted Bridge v1
architecture. An executable **headless** Bridge client exists only as the
`spikes/bridge-v1-headless` integration harness; no production mobile UI,
Bridge/protocol publication, hosted deployment, or store build exists. The
historical `spikes/expo-prebuild` lab may still answer narrow Expo/React Native
runtime-feasibility questions (see the
[runtime decision brief](docs/decisions/react-native-runtime.md)), but new
product work targets the Bridge model described here, not the retired
relay/Noise design.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## License and attribution

Licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for
upstream attribution. “Craft”, “Craft Agents”, and related marks belong to their
respective owners; attribution does not imply endorsement or affiliation.
