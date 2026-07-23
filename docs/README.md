# Mkrate Mobile documentation

This index describes the acceptance contract for a future implementation. None
of these documents claim that a mobile app, protocol package, or relay deployment
currently exists.

## Product and trust model

1. [Architecture](architecture.md) — components, authority, multi-PC model, and
   proposed source tree.
2. [Threat model](threat-model.md) — assets, trust boundaries, attackers,
   controls, and residual risks.
3. [Pairing](pairing.md) — QR/manual entry, desktop approval, SAS, and failure
   lifecycle.
4. [Credential lifecycle](credentials.md) — per-binding keys, secure storage,
   rotation, revocation, deletion, and recovery.

## Data and protocol contracts

5. [Ordered chat/event contract](event-contract.md) — durable timeline identity,
   ordering, errors, replay, resync, and conflict handling.
6. [Protocol consumption and governance](protocol-governance.md) — canonical
   ownership, pinning, and the prohibition on copied schemas.
7. [Client conformance gate](conformance.md) — native stack and fixture gates
   required before beta.

## Delivery decisions

8. [Milestones and acceptance criteria](roadmap.md) — proposed phases without an
   app scaffold.
9. [Expo vs bare React Native](decisions/react-native-runtime.md) — an explicitly
   open decision and the evidence required to resolve it.

## Brand

10. [Brand subset](assets/BRAND.md) — documentation-only Mkrate mark/wordmark/
    lockup/app-icon source and palette essentials; no packaged asset exists yet.

## Normative language

**MUST**, **MUST NOT**, **SHOULD**, and **MAY** describe future conformance
requirements. “Planned”, “proposed”, and “future” are intentionally used where
no implementation or deployment exists.
