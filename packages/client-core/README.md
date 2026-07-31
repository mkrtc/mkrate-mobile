# Mkrate Mobile client core

`@mkrate/mobile-client-core` is the production-oriented, platform-independent
Bridge v1 lifecycle and policy core. It is a fresh module; it does not promote
or import `spikes/bridge-v1-headless`.

## Implemented boundary

- explicit pure lifecycle reducer with legal transitions, connection epochs,
  and operation epochs;
- exact authenticated authority tuple
  `(origin, deploymentId, instanceId, bindingId, deviceId, connectionEpoch)`;
- single-flight lifecycle operations and non-replacing command correlation;
- full response and subscription-route correlation;
- deadlines, conservative mutating-command ambiguity, bounded reconnect, and
  terminal revoked/expired close handling;
- tuple-scoped `CredentialVault` and transactional `ReplicaStore` interfaces;
- durable-before-ack token rotation and durable local cleanup before a revoke
  call settles;
- terminal per-session resync until a durable replacement snapshot commits;
- a closed metadata-only logger boundary that cannot accept wire messages or
  application payload fields; and
- byte-for-byte installed-package binding to the approved protocol tarball,
  canonical conformance checksums, fixture inputs, and runtime parsers.

## Deliberately not implemented

This package does **not** provide a Keychain/Keystore implementation, local
replica database, real WebSocket/TLS adapter, React Native shell, background
policy, or push integration. In particular, the test vault and replica live
only under `tests/`; they are not exported production storage and are not
secure-storage evidence.

A platform `CredentialVault` must resolve `install`/`delete` only after a
durable atomic commit and must enforce compare-and-swap revisions for the
exact tuple. A `ReplicaStore` must make each snapshot replace, append,
resync marker, and binding clear one durable transaction. A transport adapter
must enforce normal platform TLS trust (or an explicitly configured test CA in
headless E2E); certificate verification bypasses are forbidden.

## Verification

Use exact Bun 1.3.14:

```sh
bun install --frozen-lockfile
bun run verify
```

The parent repository's `bun run verify` runs the active client-core and
repository policy gates. The old 1.0.0 headless spike is archived evidence and
is intentionally excluded from current-protocol conformance.
