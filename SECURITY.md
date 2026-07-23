# Security Policy

## Current status

Mkrate Mobile is pre-bootstrap and contains no executable application. The
security-sensitive documents in this repository are specifications, not claims
that cryptography, pairing, secure storage, or relay connectivity is implemented.

## Reporting a vulnerability

Do not publish credentials, pairing material, device identifiers, private
session content, or proof-of-concept secrets in a public issue.

No public repository or private vulnerability intake channel has been created
for this project yet. Before the first executable client code is accepted, the
maintainers **must** publish a private reporting channel and response policy.
Until then:

- documentation errors that contain no sensitive details may be proposed as a
  normal patch;
- sensitive findings should be held privately rather than posted publicly;
- do not probe infrastructure or `relay.mkrate.ru`: this repository does not
  claim that any Mkrate relay is deployed or authorized for testing.

## Security invariants for future code

A future client must not be considered beta-ready unless it:

1. reproduces the canonical Mkrate Relay protocol and Noise fixtures;
2. keeps every binding's Ed25519, X25519, and relay credential material in
   platform secure storage under explicit access-control and deletion rules;
3. isolates authority by `(deviceId, desktopInstanceId, bindingId)`;
4. rejects cross-desktop replay, downgrade, transcript substitution, unknown
   schema versions, and unauthenticated state changes;
5. treats relay transport as untrusted and protects payloads with E2EE above WSS;
6. preserves user-visible errors and interrupted turns in the ordered session
   timeline without leaking raw stack traces, secrets, hidden prompts, or
   sensitive tool input; and
7. fails closed when revocation, rotation, protocol pinning, or secure storage
   cannot be verified.

See the [threat model](docs/threat-model.md), [credential lifecycle](docs/credentials.md),
and [conformance gate](docs/conformance.md).

## Supported versions

There are no released or supported versions yet.
