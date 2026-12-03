import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthBand } from '@/components/AuthBand';
import { Button } from '@/components/Button';
import { OtpField } from '@/components/OtpField';
import { Screen } from '@/components/Screen';
import { colors, spacing } from '@/constants/theme';
import { OTP_LENGTH } from '@/lib/otp';
import { friendlyAuthError } from '@/lib/authErrors';
import { formatNigerianPhone, normalizeNigerianPhone } from '@/lib/phone';
import { supabase } from '@/lib/supabase';
import { Text } from '@/components/ui/Text';

// Matches auth.sms.max_frequency in supabase/config.toml and the hosted setting.
const RESEND_SECONDS = 60;

export default function VerifyScreen() {
  const params = useLocalSearchParams<{ phone?: string }>();
  const phone = normalizeNigerianPhone(params.phone ?? '');

  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  if (!phone) {
    return <Redirect href="/sign-in" />;
  }

  async function verify(token: string) {
    if (token.length !== OTP_LENGTH || verifying || !phone) return;
    setError(null);
    setInfo(null);
    setVerifying(true);
    const { error: verifyError } = await supabase.auth.verifyOtp({ phone, token, type: 'sms' });
    setVerifying(false);
    if (verifyError) {
      setError(friendlyAuthError(verifyError));
      setCode('');
    }
    // On success the session changes and the root layout moves the user on.
  }

  async function resend() {
    if (!phone) return;
    setError(null);
    setInfo(null);
    setResending(true);
    const { error: otpError } = await supabase.auth.signInWithOtp({ phone });
    setResending(false);
    if (otpError) {
      setError(friendlyAuthError(otpError));
      return;
    }
    setInfo('We sent you a new code.');
    setSecondsLeft(RESEND_SECONDS);
  }

  return (
    <Screen
      band={
        <AuthBand
          title="Enter your code"
          subtitle={`We sent a 6-digit code to ${formatNigerianPhone(phone)}.`}
        />
      }
    >
      <View style={styles.numberRow}>
        <Text variant="body" style={styles.muted}>
          Wrong number?
        </Text>
        <Button title="Change number" variant="ghost" onPress={() => router.back()} />
      </View>
      <OtpField
        value={code}
        onChange={(digits) => {
          setCode(digits);
          if (digits.length === OTP_LENGTH) verify(digits);
        }}
        error={error}
        disabled={verifying}
        autoFocus
      />
      {info ? <Text style={styles.info}>{info}</Text> : null}
      <Button title="Verify" onPress={() => verify(code)} loading={verifying} disabled={code.length !== OTP_LENGTH} />
      {secondsLeft > 0 ? (
        <Text variant="body" style={[styles.muted, styles.center]}>
          You can resend the code in {secondsLeft}s
        </Text>
      ) : (
        <Button title="Resend code" variant="ghost" onPress={resend} loading={resending} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  numberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.s2 },
  muted: { color: colors.inkMuted },
  center: { textAlign: 'center' },
  info: { fontSize: 14, lineHeight: 20, color: colors.success },
});
