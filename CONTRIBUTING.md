# Contributing to Mkrate Mobile

Thank you for helping build a mobile client for self-hosted Mkrate Bridge
deployments. The repository is resetting from a superseded opaque
end-to-end-encrypted relay design to a trusted self-hosted **Bridge**
architecture (see [docs/architecture.md](docs/architecture.md)). A fresh
platform-independent client core now exists under `packages/client-core`;
React Native application scaffolding, platform adapters, package publication,
deployment, real service credentials, and store release remain out of scope.

By contributing, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
Contributions are licensed under the [Apache License 2.0](LICENSE).

## Before proposing a change

1. Read the [documentation index](docs/README.md), especially architecture,
   threat model, protocol governance, and conformance requirements.
2. State the user problem and which invariant or acceptance criterion changes.
3. For security or protocol changes, identify affected trust boundaries,
   token/expiry/revocation behavior, migration path, and fixture updates.
4. Do not copy Bridge schemas or canonical encoders into this repository.
   Propose protocol changes in the future canonical Mkrate Bridge protocol
   repository first.
5. Keep claims truthful: specifications are not implementations, packages are
   not published, and no hosted Bridge is claimed to be live. A Bridge exists
   only where a user has self-hosted one at a URL they control.

## Documentation changes

- Use relative Markdown links within the repository.
- Use normative **MUST**, **MUST NOT**, **SHOULD**, and **MAY** only for behavior
  that is intended to become an acceptance gate.
- Keep authority scoped by `deploymentId` and `instanceId`; examples
  must not imply a global account, a central Mkrate-hosted Bridge, or a
  cross-deployment credential.
- Include failure, timeout, rejection, revocation, reinstall, reconnect, and
  recovery behavior where applicable.
- Run local link/structure checks and `git diff --check` before review.

## Historical spike code

`spikes/expo-prebuild` was built against the superseded relay/Noise/SAS
design and is kept only as historical Expo/React Native native-runtime
evidence (see [docs/decisions/react-native-runtime.md](docs/decisions/react-native-runtime.md)).
It is not the active Bridge client. Do not extend it toward the retired
relay protocol, and do not treat its README or evidence files as normative
for the current architecture. New Bridge lifecycle/policy work belongs in the
separate `packages/client-core` boundary under an approved scope, never by
growing either historical/disposable spike in place.

## Commit and review hygiene

- Use focused commits with imperative summaries.
- Do not commit secrets, generated credentials, local environment files, or
  captured user/session data.
- Update security and architecture documents when behavior changes.
- Expect protocol, security, mobile platform, accessibility, and failure-mode
  review before beta-sensitive changes merge.
