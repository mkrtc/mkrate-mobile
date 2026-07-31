# Mkrate Mobile documentation

This index describes the acceptance contract for the **trusted self-hosted
Bridge** architecture. A production-oriented platform-independent client core
now exists under [`packages/client-core`](../packages/client-core/README.md).
A Wave D test-only Node WSS driver and subprocess-persistent JSON vault/replica
now exist for headless interoperability, but no production mobile app, platform
vault/WSS/database adapter, published protocol package, Bridge deployment, or
store release is claimed. A disposable
`spikes/expo-prebuild` lab exists in Git as historical evidence from a
**superseded** opaque end-to-end-encrypted relay design; it is not the
active Bridge client (see
[the runtime decision brief](decisions/react-native-runtime.md)).

## Product and trust model

1. [Architecture](architecture.md) — components, authority, self-hosted
   Bridge boundary, multi-desktop/multi-deployment model, and proposed
   source tree.
2. [Threat model](threat-model.md) — assets, trust boundaries, attackers,
   controls, and residual risks under a trusted-Bridge, no-payload-logging
   design.
3. [Pairing and connection states](pairing.md) — QR/manual enrollment,
   desktop approval, token issuance, and the mobile connection-state model.
4. [Credential lifecycle](credentials.md) — per-binding opaque tokens, secure
   storage, rotation, revocation, deletion, and recovery.

## Data and protocol contracts

5. [Ordered chat/event contract](event-contract.md) — durable timeline
   identity, ordering, errors, replay, resync, and conflict handling.
6. [Protocol consumption and governance](protocol-governance.md) — canonical
   ownership of the future `@mkrate/bridge-protocol`, pinning, and the
   prohibition on copied schemas.
7. [Client conformance gate](conformance.md) — native stack and fixture gates
   required before beta.

## Delivery decisions

8. [Milestones and acceptance criteria](roadmap.md) — Bridge v1 milestones and
   the status of historical relay-era evidence.
9. [Expo vs bare React Native](decisions/react-native-runtime.md) — historical
   Expo prebuild evidence, gathered under the retired relay/Noise design, and
   the remaining decision gate for the Bridge client.

## Brand

10. [Brand subset](assets/BRAND.md) — canonical documentation assets and palette;
    disposable spike template assets are not approved product branding.

## Normative language

**MUST**, **MUST NOT**, **SHOULD**, and **MAY** describe future conformance
requirements. “Planned”, “proposed”, and “future” remain intentional where a
mandatory native implementation, publication, or deployment does not exist.
