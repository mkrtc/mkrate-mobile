import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  evaluateManualCode,
  formatManualCodeDraft,
  type ManualCodeOutcome,
} from './manualCodeState';
import { type PrototypePalette, usePrototypeTheme } from './theme';

type ManualCodeScreenProps = {
  onBack: () => void;
};

export default function ManualCodeScreen({ onBack }: ManualCodeScreenProps) {
  const [value, setValue] = useState('');
  const [outcome, setOutcome] = useState<ManualCodeOutcome>({ kind: 'idle' });
  const inputRef = useRef<TextInput>(null);
  const { colors, scheme } = usePrototypeTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const goBack = useCallback(() => {
    Keyboard.dismiss();
    onBack();
  }, [onBack]);

  const submit = useCallback(() => {
    const next = evaluateManualCode(value);
    setOutcome(next);
    if (next.kind === 'valid') {
      setValue('');
      Keyboard.dismiss();
    }
  }, [value]);

  const tryAgain = useCallback(() => {
    setOutcome({ kind: 'idle' });
    setValue('');
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View>
            <View style={styles.topBar}>
              <Pressable
                accessibilityLabel="Back"
                accessibilityRole="button"
                hitSlop={8}
                onPress={goBack}
                style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
              >
                <Text style={styles.backText}>‹</Text>
              </Pressable>
              <Text style={styles.topBarTitle}>Manual connection</Text>
              <View style={styles.topBarSpacer} />
            </View>

            {outcome.kind === 'valid' ? (
              <View style={styles.successContent}>
                <View style={styles.successMark}>
                  <Text style={styles.successMarkText}>✓</Text>
                </View>
                <Text accessibilityRole="header" style={styles.successTitle}>Code format accepted</Text>
                <Text accessibilityLiveRegion="polite" style={styles.successBody}>
                  The code is valid. No connection has started yet.
                </Text>
                <View style={styles.successNote}>
                  <Text style={styles.successNoteText}>
                    Your computer will still need to verify and approve this phone.
                  </Text>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.hero}>
                  <View style={styles.codeGlyph}>
                    <Text style={styles.codeGlyphText}>••••—••••</Text>
                  </View>
                  <Text accessibilityRole="header" style={styles.title}>Enter connection code</Text>
                  <Text style={styles.subtitle}>
                    On your computer, open Connect Mkrate Mobile and choose the manual code option.
                  </Text>
                </View>

                <View style={styles.instructionsCard}>
                  <View style={styles.instructionRow}>
                    <StepNumber colors={colors}>1</StepNumber>
                    <Text style={styles.instructionText}>Open Mkrate on your computer.</Text>
                  </View>
                  <View style={styles.instructionDivider} />
                  <View style={styles.instructionRow}>
                    <StepNumber colors={colors}>2</StepNumber>
                    <Text style={styles.instructionText}>Enter the short-lived code shown there.</Text>
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text nativeID="manual-code-label" style={styles.fieldLabel}>Connection code</Text>
                  <TextInput
                    ref={inputRef}
                    accessibilityLabelledBy="manual-code-label"
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoCorrect={false}
                    maxLength={64}
                    onChangeText={(next) => {
                      setValue(formatManualCodeDraft(next));
                      if (outcome.kind !== 'idle') setOutcome({ kind: 'idle' });
                    }}
                    onSubmitEditing={submit}
                    placeholder="ABCD-2345"
                    placeholderTextColor={colors.muted}
                    returnKeyType="done"
                    selectionColor={colors.primary}
                    spellCheck={false}
                    style={[styles.input, outcome.kind === 'invalid' && styles.inputInvalid]}
                    textContentType="none"
                    value={value}
                  />
                  {outcome.kind === 'invalid' ? (
                    <Text accessibilityLiveRegion="assertive" accessibilityRole="alert" style={styles.errorText}>
                      Check the code and try again.
                    </Text>
                  ) : (
                    <Text style={styles.fieldHint}>Codes use letters and numbers in the format shown above.</Text>
                  )}
                </View>
              </>
            )}
          </View>

          <View style={styles.actions}>
            {outcome.kind === 'valid' ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  onPress={tryAgain}
                  style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryPressed]}
                >
                  <Text style={styles.primaryButtonText}>Try another code</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={goBack}
                  style={({ pressed }) => [styles.secondaryButton, pressed && styles.secondaryPressed]}
                >
                  <Text style={styles.secondaryButtonText}>Back to connect</Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                accessibilityRole="button"
                disabled={value.trim().length === 0}
                onPress={submit}
                style={({ pressed }) => [
                  styles.primaryButton,
                  value.trim().length === 0 && styles.primaryDisabled,
                  pressed && value.trim().length > 0 && styles.primaryPressed,
                ]}
              >
                <Text style={styles.primaryButtonText}>Continue</Text>
              </Pressable>
            )}
            <Text style={styles.privacyText}>The code isn’t saved or sent anywhere in this prototype.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function StepNumber({ children, colors }: { children: ReactNode; colors: PrototypePalette }) {
  return (
    <View style={[stylesStatic.stepNumber, { backgroundColor: colors.companionSurface }]}>
      <Text style={[stylesStatic.stepNumberText, { color: colors.accentText }]}>{children}</Text>
    </View>
  );
}

const createStyles = (colors: PrototypePalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  keyboardView: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24, gap: 28 },
  topBar: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 48, height: 48, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  backText: { color: colors.text, fontSize: 37, lineHeight: 40, fontWeight: '300', marginTop: -4 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  topBarTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  topBarSpacer: { width: 48, height: 48 },
  hero: { alignItems: 'center', marginTop: 30 },
  codeGlyph: { minWidth: 152, height: 54, borderRadius: 16, backgroundColor: colors.companionSurface, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  codeGlyphText: { color: colors.accentText, fontFamily: 'monospace', fontSize: 18, fontWeight: '700', letterSpacing: 2 },
  title: { color: colors.text, fontSize: 31, lineHeight: 38, fontWeight: '700', letterSpacing: -0.8, textAlign: 'center' },
  subtitle: { maxWidth: 350, marginTop: 12, color: colors.muted, fontSize: 15, lineHeight: 23, textAlign: 'center' },
  instructionsCard: { marginTop: 28, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 16 },
  instructionRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12 },
  instructionDivider: { height: StyleSheet.hairlineWidth, marginLeft: 42, backgroundColor: colors.border },
  instructionText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 20 },
  fieldGroup: { marginTop: 26 },
  fieldLabel: { color: colors.text, fontSize: 13, fontWeight: '700', marginBottom: 9 },
  input: { minHeight: 60, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 18, fontFamily: 'monospace', fontSize: 22, fontWeight: '700', letterSpacing: 3, textAlign: 'center' },
  inputInvalid: { borderColor: colors.danger },
  errorText: { color: colors.danger, fontSize: 13, lineHeight: 19, marginTop: 8 },
  fieldHint: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
  actions: { gap: 12 },
  primaryButton: { minHeight: 56, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryPressed: { backgroundColor: colors.primaryPressed, transform: [{ scale: 0.99 }] },
  primaryDisabled: { opacity: 0.42 },
  primaryButtonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  secondaryButton: { minHeight: 54, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  secondaryPressed: { backgroundColor: colors.secondaryPressed, transform: [{ scale: 0.99 }] },
  secondaryButtonText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  privacyText: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 2 },
  successContent: { alignItems: 'center', marginTop: 72 },
  successMark: { width: 76, height: 76, borderRadius: 26, backgroundColor: colors.successSurface, alignItems: 'center', justifyContent: 'center', marginBottom: 26 },
  successMarkText: { color: colors.success, fontSize: 36, fontWeight: '800' },
  successTitle: { color: colors.text, fontSize: 30, lineHeight: 37, fontWeight: '700', letterSpacing: -0.8, textAlign: 'center' },
  successBody: { maxWidth: 340, color: colors.muted, fontSize: 16, lineHeight: 24, textAlign: 'center', marginTop: 12 },
  successNote: { maxWidth: 360, marginTop: 26, borderRadius: 16, backgroundColor: colors.successSurface, paddingHorizontal: 18, paddingVertical: 14 },
  successNoteText: { color: colors.success, fontSize: 13, lineHeight: 20, textAlign: 'center' },
});

const stylesStatic = StyleSheet.create({
  stepNumber: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { fontSize: 12, fontWeight: '800' },
});
