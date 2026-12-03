import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { colors, fonts, radius, spacing } from '@/constants/theme';
import { cleanOtp, OTP_LENGTH, otpBoxes } from '@/lib/otp';

type OtpFieldProps = {
  value: string;
  /** Called with digits only, at most 6. */
  onChange: (code: string) => void;
  error?: string | null;
  disabled?: boolean;
  autoFocus?: boolean;
};

/**
 * Six boxes for the SMS code. Underneath is ONE ordinary input (number pad,
 * `sms-otp` autofill, paste), so Android's code autofill and screen readers work
 * as with a plain field; the boxes only show what it holds.
 */
export function OtpField({ value, onChange, error, disabled = false, autoFocus = false }: OtpFieldProps) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const { digits, active } = otpBoxes(value);

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => input.current?.focus()}
        disabled={disabled}
        accessible={false}
        style={styles.row}
      >
        {digits.map((digit, i) => (
          <View
            key={i}
            style={[
              styles.box,
              !!digit && styles.boxFilled,
              focused && i === active && styles.boxActive,
              !!error && styles.boxError,
            ]}
          >
            <Text style={styles.digit}>{digit}</Text>
          </View>
        ))}
        <TextInput
          ref={input}
          value={value}
          onChangeText={(text) => onChange(cleanOtp(text))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable={!disabled}
          autoFocus={autoFocus}
          keyboardType="number-pad"
          autoComplete="sms-otp"
          textContentType="oneTimeCode"
          maxLength={OTP_LENGTH}
          caretHidden
          accessibilityLabel="6-digit code"
          accessibilityHint={error ?? undefined}
          style={styles.hiddenInput}
        />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.s2 },
  row: { flexDirection: 'row', gap: spacing.s2, justifyContent: 'space-between' },
  box: {
    flex: 1,
    maxWidth: 52,
    aspectRatio: 0.85,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxFilled: { borderColor: colors.ink },
  boxActive: { borderWidth: 2, borderColor: colors.adire },
  boxError: { borderColor: colors.danger },
  digit: { fontFamily: fonts.extraBold, fontSize: 24, lineHeight: 30, color: colors.ink, fontVariant: ['tabular-nums'] },
  // Covers the boxes so taps, long-press paste and autofill reach the real input.
  hiddenInput: { ...StyleSheet.absoluteFill, opacity: 0.01, color: 'transparent' },
  error: { fontSize: 14, lineHeight: 20, color: colors.danger },
});
