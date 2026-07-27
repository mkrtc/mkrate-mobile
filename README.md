# Mkrate Mobile

> [!IMPORTANT]
> **No production mobile application exists in this repository yet.** It now
> contains a disposable M1 Expo prebuild native evidence lab. The lab is not a
> product scaffold, beta, published package, deployed service, or store build.

Mkrate Mobile is the planned thin mobile client for independently operated
Mkrate Desktop instances. Each desktop remains the authoritative server for its
own sessions, tools, sources, files, and credentials. The mobile client will not
move that authority into a hosted Mkrate service.

## M1 status

The approved [`spikes/expo-prebuild`](spikes/expo-prebuild/README.md) lab pins
Expo SDK 57 / React Native 0.86, an exact clean local relay-protocol artifact,
and an application-owned Rust/Swift/Kotlin boundary. Host conformance and
Android arm64/x86_64 Rust JNI release packaging and an API 36 x86_64 emulator
primitive runtime probe pass, but physical/arm64 execution, opaque Noise state,
secure vault, camera/SAS, lifecycle WebSocket, push delivery,
iOS, minimum-OS, signing, and physical-device security evidence remain blocked
or incomplete.

Generated native projects are disposable and ignored. No production crypto
implementation, released package, production store/signing identifier, or
deployed service exists.

The intended transport includes a future opaque end-to-end encrypted relay at
`relay.mkrate.ru`. That hostname is a design target, **not a claim that a relay
is deployed or available**.

## Non-negotiable architecture

- React Native thin client; Expo prebuild/CNG is the provisional M1 candidate,
  while the final Expo-versus-bare decision remains evidence-gated.
- Multiple independent desktop PCs are supported from day one.
- Every mobile datum and route is scoped by a stable `desktopInstanceId`.
- Sessions, tools, sources, files, model execution, and source credentials stay
  on the owning desktop.
- There is no hosted Craft/Mkrate backend or cloud session store.
- Relay traffic is opaque E2EE above WSS; the relay performs admission,
  presence, pairing coordination, and routing, not Mkrate execution.
- A device has a separate binding identity and revocation boundary for each
  desktop. One desktop cannot grant authority over another.
- User-visible timeline failures remain ordered, durable, and visible; they
  must never disappear or be rewritten as success.

## Documentation

Start with the [documentation index](docs/README.md).

- [Architecture](docs/architecture.md)
- [Threat model](docs/threat-model.md)
- [Pairing](docs/pairing.md)
- [Credential lifecycle](docs/credentials.md)
- [Ordered chat/event contract](docs/event-contract.md)
- [Client conformance gate](docs/conformance.md)
- [Protocol consumption and governance](docs/protocol-governance.md)
- [Milestones and acceptance criteria](docs/roadmap.md)
- [Expo vs bare React Native decision brief](docs/decisions/react-native-runtime.md)
- [Brand subset](docs/assets/BRAND.md)

## Brand

Mkrate Mobile shares the Mkrate family visual identity. A documentation-only
brand subset (mark, wordmark, lockup, app-icon source, palette essentials) lives
in [docs/assets/](docs/assets/BRAND.md). The disposable spike still carries
non-production template assets; they are not approved app branding. Canonical
brand sources live in the Mkrate Desktop repository under `docs/brand/`.

## Scope of the current phase

M1 may extend only the disposable evidence lab: deterministic CNG, native
release fixtures, crypto/vault feasibility, QR/camera, lifecycle, push, and
physical-device tests. M2 production bootstrap stays blocked until the public
protocol artifact/provenance and all mandatory iOS/Android gates pass.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Executable contributions must remain
inside the approved M1 spike scope until the runtime and production bootstrap
gates close.

## License and attribution

Licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for
upstream attribution. “Craft”, “Craft Agents”, and related marks belong to their
respective owners; attribution does not imply endorsement or affiliation.
