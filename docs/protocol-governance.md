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

The approved target channel is the public exact-versioned
`@mkrate/relay-protocol` npm package built and staged by `mkrate-relay` through
GitHub OIDC, npm provenance, immutable tag/version checks, exact tarball digest,
and human 2FA approval. The relay repository now implements the compiled package,
ten-class fixture bundle, reproducible pack gate, and inert staged-publication
workflow. **No package has been published yet.** Registry provenance and the
first-publication ceremony therefore remain release blockers.

The disposable M1 lab may consume a clean, checksum-pinned local `.tgz` solely
for package-shape, host parser, and prepublication fixture evidence. Its
`protocol-artifact.lock.json` records version, tarball digest, source commit,
fixture digest, epoch/version, and the absence of registry provenance. This does
not satisfy native or release conformance.

The final channel MUST provide:

- immutable semantic version and content digest;
- authenticated provenance/signature and publisher ownership;
- canonical schemas/encoders or supported client bindings;
- complete version-matched fixtures;
- compatibility and security policy;
- changelog, deprecation window, and rollback procedure; and
- reproducible consumption in local development and CI.

Mobile release consumption MUST pin exact SemVer, lockfile integrity/SRI,
fixture-set SHA-256, protocol epoch/version, and public provenance. A GitHub
Release may only mirror the byte-identical npm tarball; it is not a second
canonical channel.

**Production client bootstrap remains blocked at the protocol adapter boundary
until publication and provenance are independently verified.** The M1 lab may
import the local artifact, but cannot ship or claim protocol/native readiness.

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
