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

## Wave D headless test composition

The repository now contains [`scripts/bridge-e2e.ts`](../../scripts/bridge-e2e.ts)
and explicitly test-only adapters under `test-only/e2e`. They compose this core
with the Node `ws` package, an explicit test CA plus normal
`bridge.localhost` hostname verification, and subprocess-persistent 0600 JSON
vault/replica files inside coordinator-owned 0700 directories. The closed
NDJSON driver exposes only finite states, counts, cursors, booleans, and logical
`primary` aliases; QR/token/payload bytes and protocol identifiers never enter
stdout. Its deployment negotiation uses the strict SemVer
`1.0.0-wave-d-e2e`.

The send-message control has a closed `reconcile` mode (`fresh`, `begin`,
`same`, or `conflict`). `fresh` is an ordinary core-generated-ID send and never
touches the journal. The first `begin` request crash-atomically records its command ID,
idempotency key, and canonical input in a private test state file. Same-ID
retries require a new physical driver process: `same` permits only identical
input, while `conflict` permits only changed input so the integrated Bridge can
prove `IDEMPOTENCY_CONFLICT`. Each same-ID attempt requires another process
restart because the production core forbids ID reuse within one lifetime.
These internal IDs and inputs never appear in control results.

A durable replica resync marker is reported as the distinct safe
`resync-required` driver state across restart. General commands cannot clear
it; only `mobile.replica.replace`, backed by one atomic snapshot replacement,
can. A withheld rotation acknowledgement is persisted and may be released
after restart only once the new WSS connection is authenticated.

Direct Bun 1.3.14 launch transparently re-execs the unopened driver under Node
with the pinned `tsx` loader because Bun shadows the `ws` package and does not
honor its custom-CA client options. This is a test harness compatibility step,
not a TLS bypass.

## Deliberately not implemented

This package does **not** provide a Keychain/Keystore implementation, production
local database, React Native/iOS/Android WebSocket adapter, React Native shell,
background policy, or push integration. The Wave D vault, replica, and Node WSS
adapter are not production exports and are not native secure-storage, platform
TLS, or device evidence.

A platform `CredentialVault` must resolve `install`/`delete` only after a
durable atomic commit and must enforce compare-and-swap revisions for the
exact tuple. A `ReplicaStore` must make each snapshot replace, append,
resync marker, and binding clear one durable transaction. A production
transport adapter must enforce normal platform TLS trust; the headless adapter
accepts only an explicit test CA and never disables certificate or hostname
verification.

## Verification

Use exact Bun 1.3.14:

```sh
bun install --frozen-lockfile
bun run verify
```

The parent repository's `bun run verify` runs the active client-core and
repository policy gates. The old 1.0.0 headless spike is archived evidence and
is intentionally excluded from current-protocol conformance.
