import type { TimelineEvent } from "@mkrate/bridge-protocol";

// The wire protocol's ordering primitive is `cursor` (an opaque decimal
// uint64 string per @mkrate/bridge-protocol's cursorSchema), not a separate
// integer sequence field. This reducer therefore dedupes by `eventId` and
// orders/detects gaps by comparing `cursor` as a BigInt -- that is the closest
// available analogue to the "seq > baseCursor" contract described in
// docs/event-contract.md for this protocol version.

export type TimelineApplyOutcome =
  | { readonly kind: "applied" }
  | { readonly kind: "duplicate" }
  | { readonly kind: "stale" }
  | { readonly kind: "gap"; readonly expectedAfter: string; readonly actual: string }
  | { readonly kind: "conflict" };

export interface SessionTimelineSnapshot {
  readonly sessionId: string;
  readonly events: readonly TimelineEvent[];
  readonly throughCursor: string;
  readonly resyncRequired: boolean;
}

function sameContent(a: TimelineEvent, b: TimelineEvent): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Ordered, deduped, gap-aware replica of one desktop session's timeline. */
export class SessionTimeline {
  readonly sessionId: string;
  readonly #byEventId = new Map<string, TimelineEvent>();
  #order: string[] = [];
  #throughCursor: bigint | null = null;
  #resyncRequired = false;

  constructor(sessionId: string) {
    this.sessionId = sessionId;
  }

  get resyncRequired(): boolean {
    return this.#resyncRequired;
  }

  get throughCursor(): string | null {
    return this.#throughCursor === null ? null : this.#throughCursor.toString();
  }

  /** Ordered events currently applied to the replica. */
  events(): readonly TimelineEvent[] {
    return this.#order.map((eventId) => {
      const event = this.#byEventId.get(eventId);
      if (event === undefined) throw new Error("Timeline index corruption");
      return event;
    });
  }

  /**
   * Snapshot replace: discards local state, installs the desktop-authored
   * event set as the new base, then reapplies it in cursor order. Matches
   * the "snapshot replace then apply seq>baseCursor" requirement: any
   * subsequently pushed event with cursor <= throughCursor is a stale/replay
   * duplicate, and this call is the only way `resyncRequired` clears.
   */
  applySnapshot(events: readonly TimelineEvent[], throughCursor: string): void {
    this.#byEventId.clear();
    this.#order = [];
    this.#throughCursor = null;
    this.#resyncRequired = false;
    const sorted = [...events].sort((a, b) => (BigInt(a.cursor) < BigInt(b.cursor) ? -1 : 1));
    for (const event of sorted) {
      this.#byEventId.set(event.eventId, event);
      this.#order.push(event.eventId);
      this.#throughCursor = BigInt(event.cursor);
    }
    const declared = BigInt(throughCursor);
    if (this.#throughCursor === null || declared > this.#throughCursor) {
      this.#throughCursor = declared;
    }
  }

  /** Applies one replayed or pushed event. Never throws on protocol data. */
  apply(event: TimelineEvent): TimelineApplyOutcome {
    const existing = this.#byEventId.get(event.eventId);
    if (existing !== undefined) {
      if (sameContent(existing, event)) return { kind: "duplicate" };
      this.#resyncRequired = true;
      return { kind: "conflict" };
    }

    const cursor = BigInt(event.cursor);
    if (this.#throughCursor !== null && cursor <= this.#throughCursor) {
      // New identity but a cursor at/behind the known frontier: either a
      // reordered delivery or a server-side rollback. Fail closed.
      this.#resyncRequired = true;
      return { kind: "stale" };
    }

    if (this.#throughCursor !== null && cursor > this.#throughCursor + 1n) {
      // The protocol cursor is opaque, but the current conformance/test
      // vectors use decimal monotonic cursors. Treat visible jumps as a stale
      // local replica and require a desktop-authored snapshot before applying
      // later events so progress/errors/subagent statuses cannot be reordered
      // over missing user-visible timeline entries.
      this.#resyncRequired = true;
      return {
        kind: "gap",
        expectedAfter: this.#throughCursor.toString(),
        actual: cursor.toString(),
      };
    }

    this.#byEventId.set(event.eventId, event);
    this.#order.push(event.eventId);
    this.#throughCursor = cursor;
    return { kind: "applied" };
  }
}

export class TimelineStore {
  readonly #sessions = new Map<string, SessionTimeline>();

  session(sessionId: string): SessionTimeline {
    let session = this.#sessions.get(sessionId);
    if (session === undefined) {
      session = new SessionTimeline(sessionId);
      this.#sessions.set(sessionId, session);
    }
    return session;
  }
}
