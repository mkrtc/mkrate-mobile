# Ordered chat and event contract

## Purpose and authority

The future mobile client renders a replica of the desktop's authoritative,
ordered, user-visible session timeline. It MUST preserve messages, progress,
subagent activity, tool outcomes, delivery outcomes, interruptions, and errors
in their original order. The mobile database is a cache; it cannot invent,
rewrite, or delete desktop truth.

A user-visible failure may **never disappear, be collapsed into an unrelated
connectivity indicator, or become false success** after reconnect, replay,
reload, snapshot, compaction, or conflict resolution.

## Identity and ordering

Every persisted event has immutable identity:

```text
(deploymentId, desktopInstanceId, sessionId, eventId)
```

- `deploymentId` identifies the self-hosted Bridge deployment the desktop is
  connected through.
- `desktopInstanceId` identifies the owning authoritative desktop within that
  deployment.
- `sessionId` is unique within that desktop namespace.
- `eventId` is stable and unique within that session.

Each event also carries:

- `sequence`: a strictly increasing desktop-assigned integer within the session;
- `cursor`: an opaque desktop-issued replay position representing this event;
- `occurredAt`: authoritative source occurrence time when known;
- `recordedAt`: authoritative desktop log-commit time;
- `receivedAt`: mobile-local diagnostic time, never used to reorder events;
- `schemaVersion`; and
- an optional safe `correlationId` for related request/turn/tool events.

`sequence` defines presentation order. Timestamps MUST NOT repair or override
sequence because clocks can skew. Two different events with the same sequence,
or one identity with different immutable content, is a protocol/integrity
conflict and triggers resync; the client MUST NOT choose by timestamp.

Cursors are opaque and scoped to `(deploymentId, desktopInstanceId, sessionId)`.
They MUST NOT be reused across Bridge deployments, desktops, or sessions.

## Immutable event envelope

After the desktop commits an event, its identity, kind, sequence, safe payload,
and authoritative timestamps are immutable. Corrections are new events that
reference the earlier event; in-place edits or deletions cannot erase historical
failures. A future redaction contract may replace sensitive display content but
must leave a visible, ordered redaction tombstone and cannot imply success.

The protocol MUST define canonical encoding, strict validation, size bounds,
and unknown-version behavior. Unknown mandatory kinds/versions fail closed and
request a compatible snapshot rather than being silently dropped.

## Required event kinds

The initial taxonomy MUST support these immutable user-visible kinds (wire names
are canonical only when defined by the Bridge/desktop protocol):

| Kind | Minimum safe meaning |
|---|---|
| `user.message` | Desktop-accepted user-authored message and client request identity |
| `assistant.message` | Assistant-authored content with turn identity and completion state |
| `progress` | Ordered user-relevant progress/status update |
| `subagent.created` | Subagent identity, safe label/title, parent relation, and state |
| `subagent.status` | Ordered subagent lifecycle transition |
| `subagent.link` | Safe resolvable reference scoped to the same owning desktop |
| `tool.summary` | Safe tool name/category and user-relevant outcome summary |
| `tool.failure` | Safe visible tool failure; sensitive input/details excluded |
| `provider.limit` | Provider/model quota, rate, context, or usage-limit failure, including messages such as `usage limit has been reached` |
| `provider.error` | Other safe provider/model error or unavailability |
| `backend.error` | Desktop/backend processing failure |
| `session.error` | Session lifecycle/state failure |
| `turn.interrupted` | Turn stopped, cancelled, disconnected, or otherwise not completed, with safe reason |
| `request.delivery` | Authoritative outcome of a mobile request: accepted, rejected, duplicate, expired, or indeterminate |

A tool failure, backend/session failure, provider limit, interrupted turn, or
subagent link MUST remain visible at its ordered position. Tool detail MAY be
collapsed in the UI, but its user-relevant failure cannot be omitted.

## Safe error payload

Every error/failure event carries a safe, displayable structure:

```text
source        stable subsystem class (provider, model, tool, backend, session, transport)
category      stable machine-readable category
message       sanitized user-facing explanation
retryability  retryable | not-retryable | unknown
correlationId safe identifier tying the failure to a turn/request/tool when available
```

Optional safe provider/model/tool labels MAY be included. The payload MUST NOT
contain raw stack traces, secrets, tokens, source credentials, hidden/system
prompts, sensitive tool input, unrestricted environment data, or raw provider
objects. Sanitization occurs on the authoritative desktop before persistence.
The client MUST not reconstruct hidden detail from logs.

## Request delivery semantics

A mobile-generated request uses a stable idempotency key scoped to one desktop
and session. Local states such as `queued`, `sending`, and `awaiting confirmation`
are outbox presentation, not authoritative session events.

The desktop emits `request.delivery` when it can authoritatively classify the
request:

- `accepted`: persisted/accepted for processing; not equivalent to successful
  assistant or tool completion;
- `rejected`: not accepted, with safe reason;
- `duplicate`: an earlier request with the same idempotency key controls outcome;
- `expired`: no longer eligible for acceptance; or
- `indeterminate`: the desktop cannot establish a stronger outcome.

The UI MUST NOT display “sent”, “completed”, or success solely because bytes
left the phone, WSS acknowledged a frame, the Bridge accepted a route, or a
connectivity banner is green.

## Connectivity versus persisted failure

Connectivity is ephemeral device state and appears as a banner/status indicator
(e.g. offline, reconnecting, desktop unavailable). It is not inserted as a
persisted session failure unless the authoritative desktop records a relevant
request/turn outcome.

Conversely, a persisted `request.delivery`, `tool.failure`, `provider.limit`,
`provider.error`, `backend.error`, `session.error`, or `turn.interrupted` event
MUST remain inline after connectivity recovers. A banner cannot replace it.
When a disconnect leaves request delivery unknown, the outbox shows uncertainty
until replay yields an authoritative event or the desktop records
`indeterminate`; the client does not infer success or failure.

## Ingestion, dedupe, and gaps

For each session the mobile replica stores the last contiguous `sequence` and
corresponding `cursor` transactionally with events.

1. Validate desktop/session namespace, schema, identity, and signature/channel.
2. If `(deploymentId, desktopInstanceId, sessionId, eventId)` exists with identical immutable
   content, treat it as a duplicate and make no visible duplicate.
3. If identity exists with different content, or sequence is already occupied
   by another event, quarantine the conflicting data and start snapshot/resync.
4. If `sequence == lastContiguous + 1`, append transactionally and advance.
5. If `sequence > lastContiguous + 1`, record a gap, do not present later events
   as a contiguous completed history, and request replay from the last good
   cursor.
6. If `sequence <= lastContiguous` but identity is unknown, treat it as rollback
   or corruption and resync; never append by arrival order.

Later events MAY be temporarily buffered with strict bounds. The UI must expose
that history is syncing rather than hiding the gap or declaring a turn complete.

## Reconnect, replay, snapshot, and resync

On reconnect, mobile sends the session's last verified cursor. The desktop
replays events after it, including all visible failures. Replay is idempotent.

If the cursor is unknown, expired, pruned, from another namespace, or integrity
checks fail, mobile requests a desktop-authored snapshot. A snapshot includes:

- owning `deploymentId`, `desktopInstanceId`, and `sessionId`;
- snapshot version/base cursor and the covered sequence range;
- ordered immutable event material or a canonical retained representation;
- explicit retention/redaction tombstones where history is unavailable; and
- integrity metadata defined by the canonical protocol.

Snapshot application is atomic. Events arriving after its base are replayed in
sequence. Mobile MUST NOT merge snapshots by timestamp, discard unmatched local
failures silently, or carry one desktop's cache into another namespace.

If a desktop's retention policy legitimately removes history, the snapshot must
show an ordered “history unavailable/retained boundary” marker rather than
fabricating continuity. Client-local unsent requests remain in the outbox and
are reconciled by idempotency key; they are not inserted into the authoritative
timeline until accepted by desktop.

## Conflict handling

On immutable-content, sequence, cursor, or snapshot conflicts the client:

1. stops applying conflicting data for that session;
2. preserves forensic-safe metadata without secrets;
3. shows a synchronization/integrity problem without rewriting prior events;
4. performs one bounded canonical resync; and
5. if conflict persists, fails closed and requires user-visible recovery rather
   than choosing a convenient branch.

The desktop remains authoritative, but “authoritative” does not permit the
client to silently erase a previously displayed user-visible failure. Any
canonical correction/redaction must arrive as explicit ordered protocol data.

## Conformance examples

A fixture suite MUST cover at least:

- duplicate replay after reconnect;
- a gap before a `provider.limit` event containing `usage limit has been reached`;
- tool failure followed by assistant explanation, preserving both;
- backend/session error and interrupted turn at their original positions;
- subagent creation, status, and link across reconnect;
- Bridge acknowledgement without desktop `request.delivery` (still uncertain);
- accepted request followed by provider failure (never shown as successful turn);
- conflicting event content/sequence forcing resync; and
- two desktops using the same `sessionId`/`eventId` values without collision.
