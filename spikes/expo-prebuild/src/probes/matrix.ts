import { RELAY_PROTOCOL_VERSION } from '@mkrate/relay-protocol';
import manifest from '@mkrate/relay-protocol/conformance/manifest.json';

export type ProbeStatus = 'PASS' | 'FAIL' | 'BLOCKED';
export type ProbeEvidence = Readonly<{
  id: 'crypto-noise' | 'secure-vault' | 'pairing-input' | 'transport-lifecycle' | 'push-wakeup' | 'clean-release-conformance';
  title: string;
  host: ProbeStatus;
  android: ProbeStatus;
  ios: ProbeStatus;
  reason: string;
}>;

if (RELAY_PROTOCOL_VERSION !== 1 || manifest.protocolVersion !== 1 || manifest.fixtureClassCount !== 10) {
  throw new Error('Unsupported or incomplete canonical protocol artifact');
}

export const artifactEvidence = Object.freeze({
  status: 'PASS' as const,
  scope: 'package-shape-and-fixtures-only',
  version: manifest.packageVersion,
  epoch: manifest.protocolEpoch,
  fixtureDigest: manifest.fixtureSetDigestSha256,
  sourceCommit: manifest.sourceCommit,
});

export const probeMatrix: readonly ProbeEvidence[] = Object.freeze([
  { id: 'crypto-noise', title: 'Crypto + Noise XX/IK', host: 'BLOCKED', android: 'BLOCKED', ios: 'BLOCKED', reason: 'Application-owned native Rust/Swift/Kotlin implementation is not selected or release-proven.' },
  { id: 'secure-vault', title: 'Per-binding secure vault', host: 'BLOCKED', android: 'BLOCKED', ios: 'BLOCKED', reason: 'Keystore/Keychain wrapping, reinstall purge, backup, and device isolation require native device evidence.' },
  { id: 'pairing-input', title: 'QR + manual pairing', host: 'PASS', android: 'BLOCKED', ios: 'BLOCKED', reason: 'Android physical QR and manual-code input pass in the prototype; relay lookup, SAS, completed pairing, and all iOS device evidence remain blocked.' },
  { id: 'transport-lifecycle', title: 'Wake, reconnect, reconcile', host: 'PASS', android: 'BLOCKED', ios: 'BLOCKED', reason: 'Pure state model passes; OS lifecycle/WebSocket behavior is not release-proven.' },
  { id: 'push-wakeup', title: 'Content-free push wake-up', host: 'PASS', android: 'BLOCKED', ios: 'BLOCKED', reason: 'Strict wake-hint parser passes; APNs/FCM delivery and token rotation need credentials/devices.' },
  { id: 'clean-release-conformance', title: 'Clean generation + release fixtures', host: 'PASS', android: 'BLOCKED', ios: 'BLOCKED', reason: 'Same-host committed clean generation is deterministic; native canonical release fixtures remain unimplemented.' },
]);
