import { describe, expect, test } from 'bun:test';
import {
  BYTE_LENGTHS,
  RELAY_PROTOCOL_VERSION,
  encodeBase64Url,
  serializeQrPairingPayload,
} from '@mkrate/relay-protocol';
import { CONFORMANCE_INPUTS } from '@mkrate/relay-protocol/fixtures';
import manifest from '@mkrate/relay-protocol/conformance/manifest.json';
import historicalEvidence from '../../evidence/m1-hardening-linux-2026-07-27.json';
import artifactLock from '../../protocol-artifact.lock.json';
import { bindingStorageNamespace } from './bindingScope';
import { artifactEvidence, probeMatrix } from './matrix';
import { validateManualPairingCode, validateQrPairingInput } from './pairing';
import { parseWakeHint } from './pushWake';
import { initialTransportState, reduceTransport } from './transportLifecycle';

const fixture = CONFORMANCE_INPUTS;

describe('canonical artifact consumption', () => {
  test('imports the exact v1 ten-class artifact without mobile-owned schemas', () => {
    expect(RELAY_PROTOCOL_VERSION).toBe(1);
    expect(manifest.protocolVersion).toBe(1);
    expect(manifest.fixtureClassCount).toBe(10);
    expect(manifest.sourceTreeState).toBe('clean');
    expect(manifest.sourceCommit).toBe(artifactLock.sourceCommit);
    expect(manifest.packageVersion).toBe(artifactLock.packageVersion);
    expect(artifactEvidence.fixtureDigest).toBe(artifactLock.fixtureSetDigestSha256);
  });

  test('binds dashboard PASS claims to recorded evidence and keeps native probes blocked', () => {
    const cleanGeneration = probeMatrix.find((probe) => probe.id === 'clean-release-conformance');
    expect(historicalEvidence.host.cleanPrebuild.status).toBe('PASS');
    expect(cleanGeneration?.host).toBe('PASS');
    expect(probeMatrix.every((probe) => probe.android === 'BLOCKED' && probe.ios === 'BLOCKED')).toBeTrue();
  });
});

describe('pairing input', () => {
  test('normalizes manual codes and accepts a bounded canonical QR', () => {
    expect(validateManualPairingCode('abcd-2345')).toBe('ABCD-2345');
    const now = 100_000;
    const serialized = serializeQrPairingPayload({
      version: 1,
      relayUrl: 'wss://relay.mkrate.ru',
      tenantId: fixture.tenantId,
      instanceId: fixture.instanceId,
      pairingSessionId: fixture.pairingSessionId,
      qrSecret: encodeBase64Url(new Uint8Array(BYTE_LENGTHS.qrSecret).fill(7)),
      expiresAtMs: now + 1_000,
      desktopRelayAuthPublicKey: fixture.desktopRelayAuthPublicKey,
      desktopNoiseStaticPublicKey: fixture.desktopNoiseStaticPublicKey,
    });
    expect(validateQrPairingInput(serialized, now).instanceId).toBe(fixture.instanceId);
    expect(() => validateQrPairingInput(serialized, now + 1_001)).toThrow(/expired/);
  });
});

describe('content-free push', () => {
  test('accepts only a versioned nonce and rejects authority or payload fields', () => {
    const wakeNonce = encodeBase64Url(new Uint8Array(BYTE_LENGTHS.opaqueId).fill(9));
    expect(parseWakeHint({ version: 1, wakeNonce })).toEqual({ version: 1, wakeNonce });
    expect(() => parseWakeHint({ version: 1, wakeNonce, command: 'run' })).toThrow(/authority/);
    expect(() => parseWakeHint({ version: 1, wakeNonce, ciphertext: 'opaque' })).toThrow(/authority/);
  });
});

describe('desktop-authoritative transport lifecycle', () => {
  test('reconciles after wake, detects gaps, forbids offline queueing, and waits for desktop ack', () => {
    expect(() => reduceTransport(initialTransportState, { type: 'SEND_COMMAND', commandId: 'c1' })).toThrow(/forbidden/);
    let state = reduceTransport(initialTransportState, { type: 'APP_FOREGROUND' });
    state = reduceTransport(state, { type: 'SOCKET_OPEN' });
    state = reduceTransport(state, { type: 'RECONCILED', latestSequence: 4 });
    state = reduceTransport(state, { type: 'SEND_COMMAND', commandId: 'c1' });
    expect(state.deliveries.c1).toBe('awaiting-desktop');
    state = reduceTransport(state, { type: 'DESKTOP_ACK', commandId: 'c1' });
    expect(state.deliveries.c1).toBe('desktop-acknowledged');
    state = reduceTransport(state, { type: 'DESKTOP_FRAME', sequence: 7 });
    expect(state.phase).toBe('reconciling');
    expect(state.resyncReason).toBe('expected-5-received-7');
  });
});

describe('binding namespace isolation', () => {
  test('separates two desktops for the same mobile device', () => {
    const common = { deviceId: fixture.deviceId, bindingId: fixture.bindingId };
    const home = bindingStorageNamespace({ ...common, desktopInstanceId: fixture.instanceId });
    const work = bindingStorageNamespace({ ...common, desktopInstanceId: encodeBase64Url(new Uint8Array(32).fill(5)) });
    expect(home).not.toBe(work);
  });
});
