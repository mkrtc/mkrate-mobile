# Security Policy

## Current status

Mkrate Mobile has no production application or supported release. It contains
a disposable executable native-runtime research lab (`spikes/expo-prebuild`)
built against a **superseded** opaque end-to-end-encrypted relay design. That
lab is historical evidence only and is not being extended toward the current
trusted self-hosted **Bridge** architecture described in this repository's
docs. Passing package, host, generated-project, or release-wiring checks in
the historical lab are not claims that pairing, secure storage, or Bridge
connectivity is production-ready for the current architecture.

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
- this repository does not claim any hosted Bridge, package, or service is
  deployed or authorized for testing. There is no shared Mkrate-operated
  Bridge to probe; a Bridge only exists where a user has self-hosted one.

## Security invariants

A future Bridge client and the Bridge server it connects to must not be
considered beta-ready unless they:

1. treat the Bridge as **trusted by its own operator only**: a single Bridge
   deployment is single-tenant, and TLS/WSS is mandatory for every mobile and
   desktop connection to it;
2. keep the Bridge from persisting or logging session, tool, or file payload
   content — Bridge-side logging is metadata-only (timestamps, binding
   identity, action type);
3. issue mobile access only after a one-time QR or manual enrollment code and
   **explicit desktop approval**, then mint a Bridge-issued opaque per-binding
   token (never a client-derived cryptographic credential);
4. keep every issued token in platform secure storage on the phone and store
   only `SHA-256(UTF-8("mkrate-bridge/token-hash/v1") || tokenBytes)`, plus
   non-sensitive metadata, on the Bridge;
5. isolate authority by `(deviceId, deploymentId, instanceId, bindingId)` so
   no binding, token, or approval on one Bridge deployment or
   desktop instance grants authority over another;
6. support bounded token expiry, rotation, and immediate desktop-initiated
   revocation, and fail closed on an expired, revoked, or
   deployment-mismatched token;
7. preserve user-visible errors and interrupted turns in the ordered session
   timeline without leaking raw stack traces, secrets, hidden prompts, or
   sensitive tool input; and
8. fail closed whenever TLS trust, token validity, or deployment identity
   cannot be verified.

See the [threat model](docs/threat-model.md), [credential lifecycle](docs/credentials.md),
and [conformance gate](docs/conformance.md).

## Supported versions

There are no released or supported versions yet.
