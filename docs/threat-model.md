# Threat model

## Scope and assumptions

This threat model covers the planned mobile client, desktop connector boundary,
and opaque relay path. It is a design gate, not an assertion that controls are
implemented. WSS protects network transport to the relay; end-to-end encryption
above WSS protects mobile-to-desktop payloads from the relay.

## Protected assets

- per-binding Ed25519 signing keys and X25519 static keys;
- relay authentication credentials and revocation state;
- pairing secrets, manual codes, SAS transcripts, and pending approvals;
- session content, event ordering, files, tool results, and request intent;
- desktop/source credentials, which MUST remain on the desktop;
- desktop, device, binding, session, event, and correlation identifiers; and
- the integrity of visible success, failure, interruption, and delivery state.

## Trust boundaries

| Boundary | Trusted for | Not trusted for |
|---|---|---|
| Mobile OS secure storage | Enforcing configured key access on a non-compromised device | Protecting data on a rooted/jailbroken or fully compromised device |
| Mobile app | Display, local encrypted replica, request intent | Authoritative execution or cross-PC grants |
| Desktop instance | Its own sessions, execution, policy, replay, revocation | Another desktop's state or credentials |
| Relay | Admission, presence, pairing coordination, opaque routing | Payload confidentiality, event truth, execution, or session storage |
| Push provider | Delivering a wakeup hint | Session content, authority, or proof of request execution |
| Camera/manual channel | Pairing lookup while leased | Authentication without desktop approval and cryptographic confirmation |

## Adversaries and failures

The design MUST account for:

- a malicious or compromised relay that observes metadata, reorders, drops,
  duplicates, delays, substitutes, or replays traffic;
- a network attacker despite WSS, including downgrade and endpoint confusion;
- a remote attacker guessing or harvesting manual pairing codes;
- a nearby attacker scanning a QR code or racing a pairing request;
- a stolen phone, compromised mobile app, rooted/jailbroken device, or restored
  device backup;
- a revoked device attempting continued use through cached credentials;
- one paired desktop attempting to claim another desktop's namespace;
- stale push messages and duplicate/background reconnects;
- malformed, oversized, or unknown-version protocol input;
- local storage corruption, partial writes, rollback, and clock skew; and
- UI failure that hides a provider limit, tool/backend error, interrupted turn,
  or uncertain request outcome.

## Required controls

### Pairing and identity

- Pairing is possible only while a desktop pairing surface is visibly open and
  its short lease remains active.
- Every request requires explicit desktop approval. Manual pairing additionally
  requires co-present comparison of a five-word SAS.
- Possession proofs and Noise transcripts bind lookup material, tenant/desktop,
  device, binding, submitted keys, and handshake bytes according to the
  canonical relay protocol.
- Credentials and revocation are per `(deviceId, desktopInstanceId, bindingId)`;
  no wildcard or cross-PC authority exists.

### Transport and protocol

- Payloads use authenticated E2EE above WSS and fail closed on authentication,
  version, transcript, epoch, or ownership mismatch.
- The client consumes pinned canonical schemas, encoders, and fixtures from the
  relay repository's approved distribution channel; local schema copies are
  forbidden.
- Replay protection, idempotent request IDs, bounded resources, and strict
  decoding are mandatory.

### Storage and UI

- Private key and relay credential material stays in platform secure storage,
  preferably non-exportable and hardware-backed where available.
- Session replicas and logs exclude source credentials, hidden prompts, raw
  stacks, and sensitive tool input. Local content retention and at-rest
  encryption require a separate decision before beta.
- The UI preserves ordered user-visible error events and distinguishes
  connectivity state from authoritative persisted request failure.
- Desktop identity is visible where confusion could cause cross-PC action.

## Residual risks and non-goals

- A fully compromised desktop can expose everything it authoritatively owns.
- A fully compromised mobile OS can observe displayed plaintext and user input.
- The relay can observe metadata such as timing, endpoints, and approximate
  traffic volume unless a later design adds padding or anonymity.
- E2EE does not guarantee availability; relay/network/desktop outages remain
  visible failures.
- The mobile app does not back up or recover desktop/source credentials.
- Push notifications cannot guarantee delivery and are not an event log.

## Review triggers

Re-run this threat model before choosing native dependencies, changing pairing
or recovery, adding analytics/crash reporting, storing files offline, enabling
push content, changing relay metadata, or introducing any hosted backend.
