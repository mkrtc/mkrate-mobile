# Credential lifecycle

## Identity model

Each mobile installation has a local `deviceId`. Enrollment creates a
distinct binding scoped to one Bridge deployment and one desktop instance
within it:

```text
(deviceId, deploymentId, instanceId, bindingId)
```

The binding owns exactly one:

- Bridge-issued **opaque token** (a 32-byte/256-bit random value) used as a
  bearer credential for authenticated Bridge requests and the session
  event stream; and
- protocol metadata needed to verify Bridge deployment identity, expiry,
  rotation epoch, and revocation state.

No token or approval for one desktop instance or Bridge deployment grants
authority over another. Desktop/source credentials never enter this
lifecycle because they never leave the desktop.

This replaces the earlier per-binding Ed25519/X25519 key-pair and Noise
credential model. There is no client-side key generation or handshake in v1;
the Bridge is the sole issuer and verifier of the token.

## Ownership and secure storage

The mobile application owns binding lifecycle orchestration, while the
platform secure-storage subsystem owns token protection. Historical M1 lab
work under `spikes/expo-prebuild` explored an application-owned Swift/Kotlin
module boundary for the retired Noise/vault design; it does not define the
current token-storage requirement, which is simpler: store one opaque token
string per binding.

Future dependency/implementation selection MUST document:

- Keychain/Keystore class and accessibility settings;
- hardware-backed/non-exportable behavior and platform fallbacks;
- biometric/device-unlock policy and background-access consequences;
- backup, migration, reinstall, and device-transfer behavior;
- atomic create/update/delete guarantees and crash recovery; and
- how test builds avoid weakening production protection.

Tokens MUST NOT cross into ordinary async storage, logs, crash reports,
analytics, clipboard, notifications, or exported session backups. Public,
non-secret binding metadata (desktop instance name, Bridge URL,
`deploymentId`, expiry) may use an application database if it remains scoped
by canonical `deploymentId`, `instanceId`, and `bindingId`.

## Bridge-side storage

The Bridge issues each token once, at approval time, and returns the raw
value to mobile exactly once. Clients never propose or mint binding tokens.
The Bridge itself MUST NOT retain the raw token: it stores only the canonical
domain-separated SHA-256 token hash/verifier (`hashBridgeToken`, domain
`mkrate-bridge/token-hash/v1`) plus non-secret binding metadata (device name,
issued/last-used/expiry timestamps, rotation count). This is not a salted
hash and the raw token is not part of logs or ordinary storage. Bridge logging
around enrollment, approval, rotation, and revocation is metadata-only — it
MUST NOT log token values or session/tool/file payload content.

## Creation and activation

A token is minted fresh by the Bridge for each approved enrollment request.
Activation occurs only after explicit desktop approval and an atomic commit
of the binding's metadata and hashed verifier on the Bridge. Incomplete
material is pending, never authenticated.

## Expiry and rotation

Tokens have a bounded lifetime (a finite, configurable TTL) rather than
living forever. Rotation is per binding and MUST be desktop-authorized
through an authenticated Bridge flow. It requires:

1. a fresh token minted by the Bridge;
2. proof under the currently valid token, or a fresh enrollment ceremony if
   the prior token already expired or was revoked;
3. a new expiry/rotation epoch bound to the canonical `deploymentId`,
   `instanceId`, and `bindingId`;
4. atomic activation with explicit acknowledgement; and
5. invalidation of the superseded token's verifier once rotation completes.

If completion is uncertain, the client fails closed and reconciles with the
Bridge. It MUST NOT guess which token is current or fall back indefinitely to
an old one.

## Revocation

The desktop is authoritative for revocation of its bindings. Revocation is
binding-specific, immediately invalidates the token's verifier on the
Bridge, blocks new authenticated actions once observed, and does not affect
unrelated bindings on other desktop instances or Bridge deployments unless
the user separately revokes them.

The mobile client MUST surface revoked state (see the `revoked` connection
state in [pairing.md](pairing.md)), close associated streams, stop outbox
retries, and delete the revoked binding's token and sensitive cache. Offline
mobile state cannot prove continued validity; reconnection must
re-authenticate and accept revocation.

## User deletion

“Remove this desktop” on mobile requires confirmation naming the desktop
instance. It MUST:

- stop streams/background work and cancel unsent local requests;
- delete the token from secure storage;
- delete local session replicas/cursors according to retention policy;
- retain no credential capable of reattachment; and
- attempt a best-effort authenticated revocation call to the Bridge when
  online.

Local deletion while offline cannot guarantee server-side revocation. The UI
must state that limitation and advise revoking the device from the desktop.
A fresh enrollment is required to reconnect.

## Backup, recovery, and reinstall decision

For v1, binding tokens are **non-recoverable and must not be included in
cloud/device backups or cross-device migration**. Historical M1 evidence
under `spikes/expo-prebuild` recorded Android backup/device-transfer
exclusions and iOS document-sharing restrictions for the retired design;
those static settings are historical context, not a substitute for a fresh
Keychain/Keystore lifecycle probe against the current token model.

Reinstall, secure-storage loss, device replacement, or corruption creates a
new installation identity and requires fresh enrollment with each desktop
instance.

Recovery consists of:

1. revoke the lost/stale binding independently on each affected desktop;
2. install/open the client as a new device; and
3. enroll separately with each desired desktop instance.

There is no global recovery secret, account escrow, cross-deployment master
authority, or mobile backup of desktop/source credentials. This favors
bounded compromise and comprehensible revocation over convenience. Any future
recoverable-credential design requires a new threat model and explicit
approval.

## Deletion verification

Because some platforms cannot prove physical flash erasure, deletion means
removing secure-storage references/keys so the token is no longer usable, and
the Bridge invalidating its verifier. Conformance tests must cover
uninstall/restore behavior, partial writes, secure-store lockouts, revoked
tokens, and isolation between two bindings on different desktop
instances/Bridge deployments.
