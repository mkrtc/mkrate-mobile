# Mkrate Mobile

> [!IMPORTANT]
> **No working mobile application exists in this repository yet.** This is a
> documentation-first foundation: it defines architecture, security invariants,
> protocol governance, and acceptance gates for a later React Native bootstrap.

Mkrate Mobile is the planned thin mobile client for independently operated
Mkrate Desktop instances. Each desktop remains the authoritative server for its
own sessions, tools, sources, files, and credentials. The mobile client will not
move that authority into a hosted Mkrate service.

## Foundation status

This repository currently contains **documentation and project policies only**.
It has no app scaffold, package manifest, lockfile, native project, crypto
implementation, released package, store identifier, or deployed service.

The intended transport includes a future opaque end-to-end encrypted relay at
`relay.mkrate.ru`. That hostname is a design target, **not a claim that a relay
is deployed or available**.

## Non-negotiable architecture

- React Native thin client; Expo versus bare React Native remains undecided.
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
in [docs/assets/](docs/assets/BRAND.md). Consistent with this repository's
pre-bootstrap status, no packaged app icon or asset pipeline exists yet; the
canonical brand sources live in the Mkrate Desktop repository under `docs/brand/`.

## Scope of the next phase

A separately approved bootstrap may create the client only after the relay
protocol has an approved pinned distribution channel and the runtime decision
has been evaluated against native Noise, secure storage, QR/camera, background
transport, and push constraints. The initial code milestone must prove protocol
fixtures and credential isolation before product UI breadth.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Executable client contributions are
premature until their milestone is approved.

## License and attribution

Licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for
upstream attribution. “Craft”, “Craft Agents”, and related marks belong to their
respective owners; attribution does not imply endorsement or affiliation.
