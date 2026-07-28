# Ordered chat and event contract

## Status and authority

This document describes the **current Trusted Bridge v1** Mobile replica contract.
The canonical wire schemas and inferred types are the vendored, hash-pinned
`@mkrate/bridge-protocol` 1.0.0 artifact. Desktop is authoritative for session
state and execution. Bridge validates and routes frames transiently over TLS/WSS;
it does not persist, queue, or replay command, result, snapshot, or timeline
payloads.

The Mobile database is only a cache. It must not invent, reorder, or rewrite
Desktop truth, and a visible failure must not become false success after
reconnect or resync.

## Current v1 namespace and identity

A Mobile binding is scoped to exactly one:

```text
(deploymentId, instanceId, bindingId)
```

A v1 timeline event contains:

```text
eventId, sessionId, cursor, occurredAtMs, payload
```

- Opaque protocol IDs (`deploymentId`, `instanceId`, `bindingId`, `eventId`,
  command/request/idempotency/subscription IDs) are canonical base64url encodings
  of exactly 16 random bytes.
- `sessionId`, `workspaceId`, and the persisted `messageId` are Desktop-owned
  safe generic IDs of 1–128 characters; Mobile must not generate or reinterpret
  them as opaque protocol IDs.
- `cursor` is a canonical unsigned 64-bit decimal string. It is scoped to one
  session under the active binding's deployment and Desktop instance.
- `occurredAtMs` is display metadata. It never overrides cursor order.

Bridge v1 has **no separate `sequence`, `recordedAt`, `schemaVersion`, or
`correlationId` fields** in a timeline event. Clients must not require those
future fields or synthesize them into the normative v1 envelope.

## Current v1 timeline payloads

The closed v1 payload union is:

- `user.message`: text;
- `assistant.message`: text and `streaming | complete | interrupted` state;
- `progress`: bounded label and `started | updated | completed` state;
- `tool.status`: bounded tool name and `started | completed | failed` state;
- `subagent.status`: linked subagent session, name, and finite lifecycle state;
- `error`: finite source/code, retryability, and Desktop-sanitized display text;
- `session.status`: finite session state.

Unknown kinds, fields, versions, malformed IDs, non-canonical cursors, or
out-of-bound content fail strict protocol parsing. Error display text is
Desktop-authored safe user content; it must not contain tokens, credentials,
raw provider objects, stack traces, hidden prompts, unrestricted tool input, or
host paths.

## Snapshot, replay, and live application

For each session Mobile stores the last contiguous cursor together with the
accepted events. The v1 recovery flow is:

1. Request `session.snapshot(sessionId)`.
2. Atomically replace the cached descriptor and ordered events with the returned
   snapshot, preserving `truncatedBefore` and `throughCursor`.
3. Request `session.subscribe(sessionId, afterCursor = throughCursor)`.
4. Apply the returned continuous replay, then matching live `timeline.event`
   frames for the exact binding, subscription, and session.
5. Accept only the next cursor. Byte-equivalent duplicate events are ignored.
6. A decreasing, conflicting, skipped, ahead, wrong-route, unknown, or pruned
   cursor enters `resync-required` and restarts from a fresh snapshot.

A non-empty replay after cursor `N` starts at `N + 1`, is consecutive, and ends
at the returned `throughCursor`. An empty replay preserves the supplied cursor
as `throughCursor`. If Desktop cannot provide a continuous bounded replay, it
returns non-retryable `RESYNC_REQUIRED` with `currentCursor`.

Snapshot and replay each contain at most 200 events. Bridge has no payload replay
buffer, so no subscription or delivery obligation survives disconnect.

## Command and message delivery semantics

Every command is scoped by `bindingId` and correlated by `commandId`; every
side-effecting retry decision also uses its stable idempotency key.

`session.send-message` is successful only when Desktop returns all of:

```text
accepted: true
messageId: Desktop-persisted safe generic ID
userMessageEventId: Bridge timeline event ID
cursor: authoritative session cursor
```

Mobile must preserve this tuple. It must not synthesize `messageId`, treat a
WebSocket send as persistence, or report success when Desktop's persisted
acknowledgement is missing or conflicting. That ambiguity is non-retryable
`RESYNC_REQUIRED`.

Every routed terminal path that can still reach Mobile returns a correlated
`command.result`:

- before Desktop delivery, `UNAVAILABLE` is retryable;
- after delivery may have occurred, read-only commands use retryable
  `UNAVAILABLE`;
- `session.send-message` and `session.cancel` use non-retryable
  `DELIVERY_UNKNOWN` with no retry delay.

If Mobile's own socket disappears before a command result arrives, it applies
the same conservative local classification: mutating commands settle as
`DELIVERY_UNKNOWN`; read-only commands settle as `UNAVAILABLE`. It never blindly
retries a possible side effect.

Connectivity is ephemeral state shown separately from the persisted timeline.
A reconnect banner cannot erase an ordered `error`, interrupted assistant
message, failed tool status, or other Desktop-authored event.

## Conflict and fail-closed behavior

On identity, route, content, cursor, or snapshot conflict, Mobile:

1. stops applying data for that session;
2. retains only forensic-safe metadata without secrets or payload logs;
3. exposes `resync-required`;
4. performs one bounded canonical snapshot/resubscribe; and
5. requires explicit recovery if the conflict persists.

Credential ambiguity is separate from timeline resync. Pairing interruption,
rotation delivery ambiguity, rotation vault-write failure, revocation ambiguity,
expiry, and revocation use their explicit lifecycle states and block ordinary
commands until recovery.

## Non-normative future taxonomy

Names previously proposed here—including `subagent.created`, `subagent.link`,
`tool.summary`, `tool.failure`, `provider.limit`, `provider.error`,
`backend.error`, `session.error`, `turn.interrupted`, `request.delivery`,
redaction tombstones, a separate sequence number, and richer correlation
metadata—are **future product taxonomy only**. They are not Bridge v1 wire kinds
or required fields.

Adding any of them requires a versioned protocol change, updated strict schemas,
conformance vectors, artifact hashes, Desktop and Mobile consumers, security
review, and migration behavior. Until then, clients implement only the closed v1
union above.
