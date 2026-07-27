# Security Policy

## Current status

Mkrate Mobile has no production application or supported release. It contains a
disposable executable M1 native evidence lab. Passing package, host, generated-
project, or release-wiring checks are not claims that cryptography, pairing,
secure storage, push, or relay connectivity is production-ready.

## Reporting a vulnerability

Do not publish credentials, pairing material, device identifiers, private
session content, or proof-of-concept secrets in a public issue.

Report privately through GitHub's private vulnerability reporting on the Mkrate
Mobile repository: **Security → Advisories → "Report a vulnerability"**, i.e.
<https://github.com/mkrtc/mkrate-mobile/security/advisories/new>. No dedicated
security mailbox is operated; use the GitHub private advisory flow rather than
email. In addition:

- documentation errors that contain no sensitive details may be proposed as a
  normal patch or [GitHub issue](https://github.com/mkrtc/mkrate-mobile/issues);
- sensitive findings should go through the private advisory flow, not a public
  issue;
- do not probe infrastructure or `relay.mkrate.ru`: this repository does not
  claim that any Mkrate relay is deployed or authorized for testing.

## Security invariants

The M1 lab and any future client must not be considered beta-ready unless they:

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
