# Contributing to Mkrate Mobile

Thank you for helping establish a secure mobile client. This repository is
currently documentation-first: executable client code, generated scaffolds,
dependencies, package publication, and deployment changes are out of scope
until a later milestone is explicitly approved.

By contributing, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
Contributions are licensed under the [Apache License 2.0](LICENSE).

## Before proposing a change

1. Read the [documentation index](docs/README.md), especially architecture,
   threat model, protocol governance, and conformance requirements.
2. State the user problem and which invariant or acceptance criterion changes.
3. For security or protocol changes, identify affected trust boundaries,
   downgrade behavior, migration path, and fixture updates.
4. Do not copy relay schemas or canonical encoders into this repository.
   Propose protocol changes in the canonical Mkrate Relay repository first.
5. Keep claims truthful: specifications are not implementations, packages are
   not published, and `relay.mkrate.ru` is not claimed to be live.

## Documentation changes

- Use relative Markdown links within the repository.
- Use normative **MUST**, **MUST NOT**, **SHOULD**, and **MAY** only for behavior
  that is intended to become an acceptance gate.
- Keep authority scoped by `desktopInstanceId`; examples must not imply a
  global account or cross-PC credential.
- Include failure, timeout, rejection, revocation, reinstall, reconnect, and
  recovery behavior where applicable.
- Run local link/structure checks and `git diff --check` before review.

## Future code changes

When code bootstrap is approved, changes must be narrow, tested, and traceable
to a milestone criterion. New native dependencies require an explicit review
of maintenance, platform coverage, cryptographic behavior, secure storage,
background execution, privacy declarations, and license/NOTICE obligations.
No dependency may redefine or fork the relay protocol contract.

## Commit and review hygiene

- Use focused commits with imperative summaries.
- Do not commit secrets, generated credentials, local environment files, or
  captured user/session data.
- Update security and architecture documents when behavior changes.
- Expect protocol, security, mobile platform, accessibility, and failure-mode
  review before beta-sensitive changes merge.
