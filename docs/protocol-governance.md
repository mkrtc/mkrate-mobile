# Protocol consumption and governance

## Canonical ownership

The Mkrate Relay repository is the canonical source of truth for all wire-level
behavior, including:

- control/binary schemas and strict decoders;
- canonical encoders and signed/transcript payloads;
- Noise handshake/stream constructions and confirmations;
- identity, epoch, replay, limits, and error semantics;
- ordered event envelopes, request delivery outcomes, snapshots, and cursors;
- security limits and safe configuration ranges; and
- positive/negative conformance fixtures.

Mkrate Mobile documents client requirements but does not own a parallel protocol.
If this repository conflicts with the pinned canonical protocol, implementation
must stop and the inconsistency must be resolved through an explicit canonical
protocol change and compatibility review.

## No schema copying

Clients MUST NOT copy, hand-transcribe, regenerate independently, or “temporarily”
fork relay schemas, encoders, constants, transcript builders, or fixtures into
the mobile tree. Copying creates silent drift in security-critical byte contracts
and is not an acceptable bootstrap shortcut.

Generated client bindings are allowed only when generation is deterministic from
the pinned canonical artifact, provenance is retained, and CI verifies the
result. Generated output must not become an independently edited source of truth.

## Pinned distribution prerequisite

No distribution channel has been approved or published yet. Before mobile
protocol implementation starts, a separate decision MUST approve a channel that
provides:

- immutable semantic version and content digest;
- authenticated provenance/signature and publisher ownership;
- canonical schemas/encoders or supported client bindings;
- complete version-matched fixtures;
- compatibility and security policy;
- changelog, deprecation window, and rollback procedure; and
- reproducible consumption in local development and CI.

Possible mechanisms (workspace package, signed release artifact, generated
binding bundle, or another method) are proposals only. This repository MUST NOT
claim a package exists until publication is separately approved and verified.

**Client bootstrap remains blocked at the protocol adapter boundary until this
prerequisite is satisfied.** UI-only prototypes must use clearly fake data and
cannot ship as protocol-compatible builds.

## Change process

1. Propose wire/security changes in the canonical relay repository.
2. Update normative schemas, encoders, fixtures, threat analysis, and compatibility
   notes there in one reviewed change.
3. Publish through the approved pinned channel.
4. Update the mobile pin and run the full shared conformance suite.
5. Update mobile UX/docs only where canonical behavior changes user experience.

Breaking changes require explicit migration/version negotiation and fail-closed
downgrade behavior. Mobile-specific convenience must not weaken relay-owned
identity, transcript, replay, limit, or revocation rules.

## Version support

Before beta, mobile must declare an explicit finite protocol support window.
Unknown or unsupported versions fail closed with a safe upgrade message. The
relay may route opaque bytes, but successful routing never proves client/desktop
protocol compatibility.
