# Protocol consumption and governance

## Canonical ownership

A future, separate Mkrate Bridge repository is the canonical source of truth
for all wire-level behavior, including:

- control schemas and strict decoders;
- canonical encoders;
- enrollment, approval, and token issuance/rotation/revocation semantics;
- identity, epoch, replay, limits, and error semantics;
- ordered event envelopes, request delivery outcomes, snapshots, and cursors;
- security limits and safe configuration ranges; and
- positive/negative conformance fixtures.

The canonical protocol package is **`@mkrate/bridge-protocol`**. It
supersedes the earlier `@mkrate/relay-protocol` line, which described the now
superseded opaque end-to-end-encrypted relay/Noise design. For the current
local vertical slice, Mobile consumes the exact vendored
`@mkrate/bridge-protocol` 1.0.1 artifact and verifies it through the root
artifact lock; package publication remains separate. None of the earlier
`@mkrate/relay-protocol` fixtures or schemas carry forward as normative for
the Bridge model.

Mkrate Mobile documents client requirements but does not own a parallel
protocol. If this repository conflicts with the pinned canonical protocol,
implementation must stop and the inconsistency must be resolved through an
explicit canonical protocol change and compatibility review.

## No schema copying

Clients MUST NOT copy, hand-transcribe, regenerate independently, or
“temporarily” fork Bridge schemas, encoders, constants, or fixtures into the
mobile tree. Copying creates silent drift in security-critical byte
contracts and is not an acceptable bootstrap shortcut.

Generated client bindings are allowed only when generation is deterministic
from the pinned canonical artifact, provenance is retained, and CI verifies
the result. Generated output must not become an independently edited source
of truth.

## Pinned distribution prerequisite

The approved target channel is a public, exact-versioned
`@mkrate/bridge-protocol` npm package, published with GitHub OIDC, npm
provenance, immutable tag/version checks, exact tarball digest, and human
approval, mirroring the publication discipline used for the retired relay
package. **No package has been built, staged, or published under this name
yet.** Registry provenance and the first-publication ceremony remain release
blockers.

Any disposable lab consuming a local, checksum-pinned artifact for
package-shape or host-parser evidence MUST record its exact version, tarball
digest, source commit, and the absence of registry provenance, and MUST NOT
be described as satisfying native or release conformance.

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

The platform-independent client-core foundation now consumes the local,
byte-bound 1.0.1 tarball. Its verifier checks the approved tarball digest,
every installed package file, canonical SHA256SUMS, all ten required fixture
classes, exported fixture inputs, hashes, QR parsing, and valid message
parsers. This is local vertical-slice conformance only.

**Beta/release consumption remains blocked until `@mkrate/bridge-protocol` is
published through the approved channel and registry provenance is independently
verified.** Local byte binding does not establish publisher identity,
immutability at the registry, or mobile release provenance.

## Change process

1. Propose wire/security changes in the canonical Bridge protocol
   repository, once it exists.
2. Update normative schemas, encoders, fixtures, threat analysis, and
   compatibility notes there in one reviewed change.
3. Publish through the approved pinned channel.
4. Update the mobile pin and run the full shared conformance suite.
5. Update mobile UX/docs only where canonical behavior changes user
   experience.

Breaking changes require explicit migration/version negotiation and
fail-closed downgrade behavior. Mobile-specific convenience must not weaken
Bridge-owned identity, token, replay, limit, or revocation rules.

## Version support

Before beta, mobile must declare an explicit finite protocol support window.
Unknown or unsupported versions fail closed with a safe upgrade message. A
Bridge may route opaque bytes, but successful routing never proves
client/desktop protocol compatibility.
