# Mkrate Mobile documentation

This index describes the acceptance contract and current M1 evidence. A
disposable Expo prebuild lab and local compiled relay-protocol artifact now
exist; no production mobile app, published package, relay deployment, or store
release is claimed.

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

8. [Milestones and acceptance criteria](roadmap.md) — M1 spike progress and
   still-blocked production phases.
9. [Expo vs bare React Native](decisions/react-native-runtime.md) — provisional
   Expo prebuild candidate evidence and the remaining decision gate.

## Brand

10. [Brand subset](assets/BRAND.md) — canonical documentation assets and palette;
    disposable spike template assets are not approved product branding.

## Normative language

**MUST**, **MUST NOT**, **SHOULD**, and **MAY** describe future conformance
requirements. “Planned”, “proposed”, and “future” remain intentional where a
mandatory native implementation, publication, or deployment does not exist.
