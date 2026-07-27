# Credential lifecycle

## Identity model

Each mobile installation has a local `deviceId`. Pairing creates a distinct
binding for one desktop:

```text
(deviceId, desktopInstanceId, bindingId)
```

The binding owns independent:

- Ed25519 signing key pair for binding possession/authentication;
- X25519 static key pair for the canonical Noise construction;
- relay authentication credential(s) scoped to that binding; and
- protocol metadata needed to verify desktop identity, epochs, versions, and
  revocation state.

No key, token, or approval for one desktop grants authority over another.
Desktop/source credentials never enter this lifecycle because they never leave
the desktop.

## Ownership and secure storage

The mobile application owns binding lifecycle orchestration, while the platform
secure-storage subsystem owns private-key/secret protection. The M1 lab now
establishes an application-owned Swift/Kotlin module boundary with no API that
returns private bytes or Noise state to JavaScript. It is capability-only: both
crypto and vault implementations remain `BLOCKED`, and generic JavaScript
key/value wrappers do not satisfy this design.

Future dependency/implementation selection MUST document:

- Keychain/Keystore class and accessibility settings;
- hardware-backed/non-exportable behavior and platform fallbacks;
- biometric/device-unlock policy and background-access consequences;
- backup, migration, reinstall, and device-transfer behavior;
- atomic create/update/delete guarantees and crash recovery; and
- how test builds avoid weakening production protection.

Private keys and relay credentials MUST NOT cross the JavaScript bridge or be
written to ordinary async storage, logs, crash reports, analytics, clipboard,
notifications, or exported session backups. Native operations should use opaque
binding/Noise handles. Public keys and non-secret labels may use an application
database if they remain scoped by `desktopInstanceId` and `bindingId`.

## Creation and activation

Keys are generated fresh on-device for each pairing request. Activation occurs
only after canonical transcript verification, explicit desktop approval, and an
atomic commit of all required credentials and metadata. Incomplete material is
pending, never authenticated.

## Rotation

Rotation is per binding and MUST be desktop-authorized through a canonical,
authenticated protocol flow. It requires:

1. fresh key/credential material;
2. proof under the currently valid binding or a fresh pairing ceremony;
3. a new epoch/version bound to desktop and binding identity;
4. atomic activation with explicit acknowledgement; and
5. destruction of superseded private material after the rollback window defined
   by the canonical protocol.

If completion is uncertain, the client fails closed and reconciles with the
desktop. It MUST NOT guess which key is current or fall back indefinitely to an
old credential.

## Revocation

The desktop is authoritative for revocation of its bindings. Revocation is
binding-specific, immediately blocks new authenticated actions once observed by
the desktop/relay contract, and does not affect unrelated PCs unless the user
separately revokes them.

The mobile client MUST surface revoked state, close associated streams, stop
outbox retries, and delete the revoked binding's private material and sensitive
cache. Offline mobile state cannot prove continued validity; reconnection must
re-authenticate and accept revocation.

## User deletion

“Remove this desktop” on mobile requires confirmation naming the desktop. It
MUST:

- stop streams/background work and cancel unsent local requests;
- delete private keys and relay credentials from secure storage;
- delete local session replicas/cursors according to retention policy;
- retain no credential capable of reattachment; and
- attempt a best-effort authenticated desktop-side revocation when online.

Local deletion while offline cannot guarantee server-side revocation. The UI
must state that limitation and advise revoking the device on the desktop. A
fresh pairing is required to reconnect.

## Backup, recovery, and reinstall decision

For v1, binding private keys and relay credentials are **non-recoverable and
must not be included in cloud/device backups or cross-device migration**. The
M1 config plugin disables Android backup/device-transfer for all app domains and
disables iOS document sharing, but those static settings are not Keychain/
Keystore lifecycle proof. iOS reinstall purge and Android wrapped-blob/alias
behavior remain mandatory device probes.
Reinstall, secure-storage loss, device replacement, or corruption creates a new
installation identity and requires fresh pairing with each desktop.

Recovery consists of:

1. revoke the lost/stale binding independently on each desktop;
2. install/open the client as a new device; and
3. pair separately with each desired desktop.

There is no global recovery secret, account escrow, cross-PC master authority,
or mobile backup of desktop/source credentials. This favors bounded compromise
and comprehensible revocation over convenience. Any future recoverable-key
design requires a new threat model and explicit approval.

## Deletion verification

Because some platforms cannot prove physical flash erasure, deletion means
removing secure-storage references/keys so protected ciphertext is no longer
usable. Conformance tests must cover uninstall/restore behavior, partial writes,
secure-store lockouts, revoked credentials, and isolation between two desktop
bindings.
