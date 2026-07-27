import { useMemo } from 'react';
import { Image, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

type Palette = {
  canvas: string;
  surface: string;
  illustrationSurface: string;
  text: string;
  primary: string;
  primaryPressed: string;
  accentText: string;
  violet: string;
  muted: string;
  border: string;
  stage: string;
  companionSurface: string;
  secondaryPressed: string;
  trustSurface: string;
  onPrimary: string;
};

const lightColors: Palette = {
  canvas: '#F6F7FB',
  surface: '#FFFFFF',
  illustrationSurface: '#FFFFFF',
  text: '#0A0F1F',
  primary: '#2452FF',
  primaryPressed: '#173FD8',
  accentText: '#2452FF',
  violet: '#7C5CFF',
  muted: '#657087',
  border: '#E2E6EF',
  stage: '#0A0F1F',
  companionSurface: '#E9EDFF',
  secondaryPressed: '#EDF0F7',
  trustSurface: '#E9EDFF',
  onPrimary: '#FFFFFF',
};

const darkColors: Palette = {
  canvas: '#080C16',
  surface: '#141A29',
  illustrationSurface: '#FFFFFF',
  text: '#F7F8FC',
  primary: '#3F60F2',
  primaryPressed: '#3150D7',
  accentText: '#8EA5FF',
  violet: '#8B70FF',
  muted: '#AAB3C5',
  border: '#2A3242',
  stage: '#11182A',
  companionSurface: '#182348',
  secondaryPressed: '#1D2536',
  trustSurface: '#182348',
  onPrimary: '#FFFFFF',
};

export default function ConnectDesktopScreen() {
  const scheme = useColorScheme();
  const colors = scheme === 'dark' ? darkColors : lightColors;
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
      >
        <View>
          <View style={styles.header}>
            <Image
              accessibilityIgnoresInvertColors
              source={require('../../assets/mkrate-icon-square.png')}
              style={styles.logo}
            />
            <Text style={styles.wordmark}>mkrate</Text>
            <View style={styles.companionPill}>
              <Text style={styles.companionText}>MOBILE</Text>
            </View>
          </View>

          <View
            accessible
            accessibilityLabel="A phone connecting securely to a desktop computer"
            style={styles.illustration}
          >
            <View style={[styles.glow, styles.glowBlue]} />
            <View style={[styles.glow, styles.glowViolet]} />
            <View style={styles.connectionLine} />
            <View style={[styles.connectionDot, styles.connectionDotOne]} />
            <View style={[styles.connectionDot, styles.connectionDotTwo]} />
            <View style={[styles.connectionDot, styles.connectionDotThree]} />

            <View style={styles.desktop}>
              <View style={styles.desktopScreen}>
                <View style={styles.desktopTopRow}>
                  <View style={styles.desktopBrandDot} />
                  <View style={styles.desktopTopLine} />
                </View>
                <View style={styles.desktopMessageWide} />
                <View style={styles.desktopMessageShort} />
                <View style={styles.desktopInput} />
              </View>
              <View style={styles.desktopStem} />
              <View style={styles.desktopBase} />
            </View>

            <View style={styles.phone}>
              <View style={styles.phoneSpeaker} />
              <View style={styles.phoneCard}>
                <View style={styles.phoneCheck}>
                  <Text style={styles.phoneCheckText}>✓</Text>
                </View>
                <View style={styles.phoneLineWide} />
                <View style={styles.phoneLineShort} />
              </View>
              <View style={styles.phoneHome} />
            </View>
          </View>

          <View style={styles.copy}>
            <Text style={styles.eyebrow}>YOUR DESKTOP, ANYWHERE</Text>
            <Text accessibilityRole="header" style={styles.title}>Connect your computer</Text>
            <Text style={styles.subtitle}>
              Use Mkrate on the go by linking this phone to a desktop you control.
            </Text>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            accessibilityHint="Opens the QR scanner in a later prototype step"
            accessibilityRole="button"
            onPress={() => undefined}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryPressed]}
          >
            <View style={styles.scanIcon}>
              <View style={[styles.scanCorner, styles.scanTopLeft]} />
              <View style={[styles.scanCorner, styles.scanTopRight]} />
              <View style={[styles.scanCorner, styles.scanBottomLeft]} />
              <View style={[styles.scanCorner, styles.scanBottomRight]} />
            </View>
            <Text style={styles.primaryButtonText}>Scan QR code</Text>
          </Pressable>

          <Pressable
            accessibilityHint="Opens manual code entry in a later prototype step"
            accessibilityRole="button"
            onPress={() => undefined}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.secondaryPressed]}
          >
            <Text style={styles.secondaryButtonText}>Enter code manually</Text>
          </Pressable>

          <View style={styles.trustRow}>
            <View style={styles.trustMark}>
              <Text style={styles.trustMarkText}>✓</Text>
            </View>
            <Text style={styles.trustText}>Your computer stays in control</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  content: { flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 22, paddingBottom: 24, gap: 28 },
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  logo: { width: 36, height: 36, borderRadius: 10 },
  wordmark: { marginLeft: 10, color: colors.text, fontSize: 22, fontWeight: '700', letterSpacing: -0.5 },
  companionPill: { marginLeft: 9, borderRadius: 7, backgroundColor: colors.companionSurface, paddingHorizontal: 8, paddingVertical: 4 },
  companionText: { color: colors.accentText, fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  illustration: { height: 244, marginTop: 28, borderRadius: 30, backgroundColor: colors.stage, overflow: 'hidden' },
  glow: { position: 'absolute', width: 190, height: 190, borderRadius: 95, opacity: 0.24 },
  glowBlue: { left: -70, top: -78, backgroundColor: colors.primary },
  glowViolet: { right: -75, bottom: -100, backgroundColor: colors.violet },
  connectionLine: { position: 'absolute', left: '52%', top: 116, width: 72, height: 2, backgroundColor: '#6676B8', transform: [{ rotate: '-7deg' }] },
  connectionDot: { position: 'absolute', top: 111, width: 8, height: 8, borderRadius: 4, backgroundColor: '#A9B4E4' },
  connectionDotOne: { left: '56%' },
  connectionDotTwo: { left: '64%', top: 107 },
  connectionDotThree: { left: '72%', top: 103, backgroundColor: colors.violet },
  desktop: { position: 'absolute', left: 24, bottom: 35, width: 190, alignItems: 'center' },
  desktopScreen: { width: 190, height: 125, borderWidth: 5, borderColor: '#DCE2FA', borderRadius: 15, backgroundColor: '#F9FAFF', padding: 13 },
  desktopTopRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 14 },
  desktopBrandDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.violet },
  desktopTopLine: { width: 49, height: 7, borderRadius: 4, backgroundColor: '#CDD5EA' },
  desktopMessageWide: { width: 118, height: 12, borderRadius: 6, backgroundColor: '#DDE4F7', marginBottom: 7 },
  desktopMessageShort: { width: 78, height: 12, borderRadius: 6, backgroundColor: '#E8ECF7' },
  desktopInput: { position: 'absolute', left: 13, right: 13, bottom: 11, height: 22, borderRadius: 8, backgroundColor: '#EEF1FA' },
  desktopStem: { width: 20, height: 15, backgroundColor: '#DCE2FA' },
  desktopBase: { width: 72, height: 7, borderRadius: 4, backgroundColor: '#DCE2FA' },
  phone: { position: 'absolute', right: 25, bottom: 25, width: 91, height: 176, borderWidth: 5, borderColor: '#FFFFFF', borderRadius: 24, backgroundColor: '#EEF1FA', paddingHorizontal: 9, paddingTop: 19 },
  phoneSpeaker: { position: 'absolute', top: 8, alignSelf: 'center', width: 24, height: 4, borderRadius: 2, backgroundColor: '#AAB4D2' },
  phoneCard: { marginTop: 17, borderRadius: 13, backgroundColor: colors.illustrationSurface, padding: 10, alignItems: 'center' },
  phoneCheck: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, marginBottom: 9 },
  phoneCheckText: { color: colors.onPrimary, fontSize: 16, fontWeight: '800' },
  phoneLineWide: { width: 45, height: 6, borderRadius: 3, backgroundColor: '#CAD2E8', marginBottom: 5 },
  phoneLineShort: { width: 30, height: 6, borderRadius: 3, backgroundColor: '#E1E5F1' },
  phoneHome: { position: 'absolute', bottom: 8, alignSelf: 'center', width: 26, height: 4, borderRadius: 2, backgroundColor: '#B5BED5' },
  copy: { marginTop: 30 },
  eyebrow: { color: colors.accentText, fontSize: 11, lineHeight: 16, fontWeight: '800', letterSpacing: 1.4 },
  title: { marginTop: 9, color: colors.text, fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -1.1 },
  subtitle: { marginTop: 12, maxWidth: 340, color: colors.muted, fontSize: 16, lineHeight: 24 },
  actions: { gap: 12 },
  primaryButton: { minHeight: 56, borderRadius: 16, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 11, shadowColor: colors.primary, shadowOpacity: 0.22, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  primaryPressed: { backgroundColor: colors.primaryPressed, transform: [{ scale: 0.99 }] },
  primaryButtonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  scanIcon: { width: 21, height: 21 },
  scanCorner: { position: 'absolute', width: 8, height: 8, borderColor: colors.onPrimary },
  scanTopLeft: { left: 0, top: 0, borderLeftWidth: 2, borderTopWidth: 2, borderTopLeftRadius: 2 },
  scanTopRight: { right: 0, top: 0, borderRightWidth: 2, borderTopWidth: 2, borderTopRightRadius: 2 },
  scanBottomLeft: { left: 0, bottom: 0, borderLeftWidth: 2, borderBottomWidth: 2, borderBottomLeftRadius: 2 },
  scanBottomRight: { right: 0, bottom: 0, borderRightWidth: 2, borderBottomWidth: 2, borderBottomRightRadius: 2 },
  secondaryButton: { minHeight: 54, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  secondaryPressed: { backgroundColor: colors.secondaryPressed, transform: [{ scale: 0.99 }] },
  secondaryButtonText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  trustRow: { minHeight: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 2 },
  trustMark: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.trustSurface },
  trustMarkText: { color: colors.accentText, fontSize: 11, fontWeight: '800' },
  trustText: { color: colors.muted, fontSize: 12, fontWeight: '500' },
});
