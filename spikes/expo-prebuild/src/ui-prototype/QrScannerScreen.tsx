import { useCallback, useMemo, useRef, useState } from 'react';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import {
  Linking,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { evaluateQrScan, type QrScanOutcome } from './qrScannerState';
import { type PrototypePalette, usePrototypeTheme } from './theme';

type QrScannerScreenProps = {
  onBack: () => void;
};

export default function QrScannerScreen({ onBack }: QrScannerScreenProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [permissionRequestFailed, setPermissionRequestFailed] = useState(false);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [outcome, setOutcome] = useState<QrScanOutcome>({ kind: 'scanning' });
  const scanLocked = useRef(false);
  const { colors, scheme } = usePrototypeTheme();

  const handlePermissionRequest = useCallback(async () => {
    setPermissionRequestFailed(false);
    try {
      await requestPermission();
    } catch {
      setPermissionRequestFailed(true);
    }
  }, [requestPermission]);

  const handleScan = useCallback((result: BarcodeScanningResult) => {
    if (result.type !== 'qr' || scanLocked.current) return;
    scanLocked.current = true;
    setOutcome(evaluateQrScan(result.data, Date.now()));
  }, []);

  const scanAgain = useCallback(() => {
    scanLocked.current = false;
    setOutcome({ kind: 'scanning' });
  }, []);

  if (!permission) {
    return (
      <StatusScreen
        colors={colors}
        scheme={scheme}
        title="Preparing camera"
        body="Checking camera access…"
        onBack={onBack}
      />
    );
  }

  if (!permission.granted) {
    const canRequest = permission.canAskAgain;
    return (
      <StatusScreen
        colors={colors}
        scheme={scheme}
        title="Camera access"
        body="Mkrate uses the camera only to scan a pairing QR code shown on your computer."
        detail={permissionRequestFailed ? 'Camera permission could not be requested. Try again or open Settings.' : undefined}
        onBack={onBack}
        actionLabel={canRequest ? 'Allow camera' : 'Open Settings'}
        onAction={canRequest
          ? () => { void handlePermissionRequest(); }
          : () => { void Linking.openSettings().catch(() => setPermissionRequestFailed(true)); }}
      />
    );
  }

  if (cameraFailed) {
    return (
      <StatusScreen
        colors={colors}
        scheme={scheme}
        title="Camera unavailable"
        body="The camera couldn’t start. Nothing was scanned or saved."
        onBack={onBack}
        actionLabel="Try again"
        onAction={() => {
          scanLocked.current = false;
          setOutcome({ kind: 'scanning' });
          setCameraFailed(false);
          setCameraAttempt((value) => value + 1);
        }}
      />
    );
  }

  if (outcome.kind !== 'scanning') {
    const valid = outcome.kind === 'valid';
    return (
      <StatusScreen
        colors={colors}
        scheme={scheme}
        tone={valid ? 'success' : 'danger'}
        title={valid ? 'Mkrate code recognized' : 'This isn’t a valid Mkrate code'}
        body={valid
          ? 'The QR format and expiry are valid. No connection has started yet.'
          : 'The code may be invalid or expired. Ask the desktop to show a fresh code.'}
        onBack={onBack}
        actionLabel="Scan again"
        onAction={scanAgain}
      />
    );
  }

  return (
    <View style={scannerStyles.container}>
      <StatusBar style="light" />
      <CameraView
        key={cameraAttempt}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        facing="back"
        onBarcodeScanned={handleScan}
        onMountError={() => setCameraFailed(true)}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={scannerStyles.scrimTop} />
      <View pointerEvents="none" style={scannerStyles.scrimBottom} />
      <SafeAreaView style={scannerStyles.overlay}>
        <View style={scannerStyles.topBar}>
          <BackButton onPress={onBack} light />
          <Text accessibilityRole="header" style={scannerStyles.headerTitle}>Scan desktop QR</Text>
          <View style={scannerStyles.topSpacer} />
        </View>

        <View style={scannerStyles.scannerArea}>
          <View accessible accessibilityLabel="Position the desktop QR code inside this frame" style={scannerStyles.frame}>
            <View style={[scannerStyles.corner, scannerStyles.topLeft]} />
            <View style={[scannerStyles.corner, scannerStyles.topRight]} />
            <View style={[scannerStyles.corner, scannerStyles.bottomLeft]} />
            <View style={[scannerStyles.corner, scannerStyles.bottomRight]} />
            <View style={scannerStyles.scanLine} />
          </View>
        </View>

        <View style={scannerStyles.instructions}>
          <Text style={scannerStyles.instructionTitle}>Point your phone at the code</Text>
          <Text style={scannerStyles.instructionBody}>The code stays on this device and isn’t saved.</Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

type StatusScreenProps = {
  colors: PrototypePalette;
  scheme: 'light' | 'dark' | 'unspecified' | null | undefined;
  title: string;
  body: string;
  detail?: string;
  onBack: () => void;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'neutral' | 'success' | 'danger';
};

function StatusScreen({
  colors,
  scheme,
  title,
  body,
  detail,
  onBack,
  actionLabel,
  onAction,
  tone = 'neutral',
}: StatusScreenProps) {
  const styles = useMemo(() => createThemedStyles(colors), [colors]);
  const badgeStyle = tone === 'success'
    ? styles.successBadge
    : tone === 'danger'
      ? styles.dangerBadge
      : styles.neutralBadge;
  const badgeTextStyle = tone === 'success'
    ? styles.successBadgeText
    : tone === 'danger'
      ? styles.dangerBadgeText
      : styles.neutralBadgeText;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <View style={styles.statusContent}>
        <BackButton onPress={onBack} colors={colors} />
        <View style={styles.statusMain}>
          <View style={[styles.statusBadge, badgeStyle]}>
            <Text style={[styles.statusBadgeText, badgeTextStyle]}>{tone === 'success' ? '✓' : tone === 'danger' ? '!' : '⌁'}</Text>
          </View>
          <Text accessibilityRole="header" style={styles.statusTitle}>{title}</Text>
          <Text style={styles.statusBody}>{body}</Text>
          {detail ? <Text accessibilityRole="alert" style={styles.statusDetail}>{detail}</Text> : null}
        </View>
        <View style={styles.statusActions}>
          {actionLabel && onAction ? (
            <Pressable
              accessibilityRole="button"
              onPress={onAction}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryPressed]}
            >
              <Text style={styles.primaryButtonText}>{actionLabel}</Text>
            </Pressable>
          ) : null}
          <Text style={styles.privacyText}>No photos or videos are captured.</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

type BackButtonProps = {
  onPress: () => void;
  light?: boolean;
  colors?: PrototypePalette;
};

function BackButton({ onPress, light = false, colors }: BackButtonProps) {
  return (
    <Pressable
      accessibilityLabel="Back"
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        scannerStyles.backButton,
        !light && { backgroundColor: colors?.surface, borderColor: colors?.border },
        pressed && scannerStyles.backPressed,
      ]}
    >
      <Text style={[scannerStyles.backText, !light && { color: colors?.text }]}>‹</Text>
    </Pressable>
  );
}

const createThemedStyles = (colors: PrototypePalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  statusContent: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 },
  statusMain: { alignItems: 'center', paddingHorizontal: 10 },
  statusBadge: { width: 72, height: 72, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 28 },
  neutralBadge: { backgroundColor: colors.companionSurface },
  successBadge: { backgroundColor: colors.successSurface },
  dangerBadge: { backgroundColor: colors.dangerSurface },
  statusBadgeText: { fontSize: 34, fontWeight: '700' },
  neutralBadgeText: { color: colors.accentText },
  successBadgeText: { color: colors.success },
  dangerBadgeText: { color: colors.danger },
  statusTitle: { color: colors.text, fontSize: 30, lineHeight: 37, fontWeight: '700', letterSpacing: -0.8, textAlign: 'center' },
  statusBody: { maxWidth: 350, marginTop: 14, color: colors.muted, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  statusDetail: { maxWidth: 350, marginTop: 14, color: colors.danger, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  statusActions: { gap: 14 },
  primaryButton: { minHeight: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  primaryPressed: { backgroundColor: colors.primaryPressed, transform: [{ scale: 0.99 }] },
  primaryButtonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  privacyText: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
});

const scannerStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#05070C' },
  overlay: { flex: 1, justifyContent: 'space-between' },
  scrimTop: { position: 'absolute', top: 0, left: 0, right: 0, height: '24%', backgroundColor: 'rgba(3, 6, 12, 0.62)' },
  scrimBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '28%', backgroundColor: 'rgba(3, 6, 12, 0.70)' },
  topBar: { minHeight: 72, paddingHorizontal: 20, paddingTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  topSpacer: { width: 48, height: 48 },
  backButton: { width: 48, height: 48, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.24)', backgroundColor: 'rgba(7,10,18,0.46)', alignItems: 'center', justifyContent: 'center' },
  backPressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  backText: { color: '#FFFFFF', fontSize: 37, lineHeight: 40, fontWeight: '300', marginTop: -4 },
  scannerArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 276, height: 276 },
  corner: { position: 'absolute', width: 48, height: 48, borderColor: '#FFFFFF' },
  topLeft: { top: 0, left: 0, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 18 },
  topRight: { top: 0, right: 0, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 18 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 18 },
  bottomRight: { right: 0, bottom: 0, borderRightWidth: 5, borderBottomWidth: 5, borderBottomRightRadius: 18 },
  scanLine: { position: 'absolute', left: 18, right: 18, top: '50%', height: 2, borderRadius: 1, backgroundColor: '#8EA5FF', shadowColor: '#8EA5FF', shadowOpacity: 0.85, shadowRadius: 8, elevation: 4 },
  instructions: { alignItems: 'center', paddingHorizontal: 24, paddingBottom: 30 },
  instructionTitle: { color: '#FFFFFF', fontSize: 18, lineHeight: 24, fontWeight: '700', textAlign: 'center' },
  instructionBody: { marginTop: 7, color: '#CBD3E4', fontSize: 13, lineHeight: 19, textAlign: 'center' },
});
