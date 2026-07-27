import { useEffect, useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import MkrateNativeSecurity from '../../modules/mkrate-native-security/src/MkrateNativeSecurityModule';
import type { NativeProbeResult, NativeSecurityCapabilities } from '../../modules/mkrate-native-security/src/MkrateNativeSecurity.types';
import { artifactEvidence, probeMatrix, type ProbeStatus } from '../probes/matrix';

const statusColor: Record<ProbeStatus, string> = {
  PASS: '#067647',
  FAIL: '#b42318',
  BLOCKED: '#b54708',
};

export default function EvidenceApp() {
  const [native, setNative] = useState<NativeSecurityCapabilities | null>(null);
  const [primitiveProbe, setPrimitiveProbe] = useState<NativeProbeResult | null>(null);
  const [nativeError, setNativeError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const runProbe = async () => {
      try {
        const capabilities = MkrateNativeSecurity.getCapabilities();
        const result = await MkrateNativeSecurity.runCryptoPrimitiveConformanceAsync(artifactEvidence.fixtureDigest);
        if (active) {
          setNative(capabilities);
          setPrimitiveProbe(result);
        }
      } catch {
        if (active) setNativeError('Native module or Rust primitive probe unavailable. No native PASS may be claimed.');
      }
    };
    void runProbe();
    return () => { active = false; };
  }, []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>DISPOSABLE M1 LAB</Text>
        <Text style={styles.title}>Native evidence, not product UI</Text>
        <Text style={styles.subtitle}>Desktop remains authoritative. No production credentials, telemetry, offline command queue, or release claim.</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Canonical artifact</Text>
          <Text style={[styles.status, { color: statusColor.PASS }]}>PASS · package shape and fixtures only</Text>
          <Text style={styles.detail}>v{artifactEvidence.version} · {artifactEvidence.epoch}</Text>
          <Text style={styles.mono}>fixture {artifactEvidence.fixtureDigest.slice(0, 16)}…</Text>
          <Text style={styles.mono}>source {artifactEvidence.sourceCommit.slice(0, 12)}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Native boundary</Text>
          {native ? (
            <>
              <Text style={styles.detail}>{native.platform} {native.nativeBoundaryLinked ? 'linked' : 'not linked'} · secret bytes cross JS: no</Text>
              {primitiveProbe ? (
                <Text style={[styles.status, { color: statusColor[primitiveProbe.status] }]}>{primitiveProbe.status} · Rust primitive runtime self-test</Text>
              ) : (
                <Text style={[styles.status, { color: statusColor.BLOCKED }]}>BLOCKED · checking Rust primitive runtime self-test</Text>
              )}
              <Text style={[styles.status, { color: statusColor.BLOCKED }]}>BLOCKED · Noise handles and vault not release-proven</Text>
            </>
          ) : (
            <Text style={[styles.status, { color: statusColor.BLOCKED }]}>{nativeError ?? 'Checking native module…'}</Text>
          )}
        </View>

        {probeMatrix.map((probe) => (
          <View key={probe.id} style={styles.card}>
            <Text style={styles.cardTitle}>{probe.title}</Text>
            <View style={styles.statusRow}>
              {(['host', 'android', 'ios'] as const).map((platform) => (
                <View key={platform} style={styles.platformStatus}>
                  <Text style={styles.platform}>{platform}</Text>
                  <Text style={[styles.status, { color: statusColor[probe[platform]] }]}>{probe[platform]}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.detail}>{probe.reason}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#101828' },
  content: { padding: 20, gap: 14 },
  eyebrow: { color: '#7cd4fd', fontSize: 12, fontWeight: '700', letterSpacing: 1.5 },
  title: { color: '#f9fafb', fontSize: 28, fontWeight: '700' },
  subtitle: { color: '#d0d5dd', fontSize: 15, lineHeight: 22, marginBottom: 6 },
  card: { backgroundColor: '#ffffff', borderRadius: 14, padding: 16, gap: 8 },
  cardTitle: { color: '#101828', fontSize: 17, fontWeight: '700' },
  statusRow: { flexDirection: 'row', gap: 10 },
  platformStatus: { flex: 1, backgroundColor: '#f2f4f7', borderRadius: 8, padding: 8 },
  platform: { color: '#667085', fontSize: 11, textTransform: 'uppercase' },
  status: { fontSize: 13, fontWeight: '700' },
  detail: { color: '#475467', fontSize: 13, lineHeight: 19 },
  mono: { color: '#344054', fontSize: 12, fontFamily: 'monospace' },
});
