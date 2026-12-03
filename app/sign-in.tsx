import { router } from 'expo-router';
import { Phone } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthBand } from '@/components/AuthBand';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { brand } from '@/constants/brand';
import { colors, spacing } from '@/constants/theme';
import { friendlyAuthError } from '@/lib/authErrors';
import { normalizeNigerianPhone } from '@/lib/phone';
import { supabase } from '@/lib/supabase';
import { Text } from '@/components/ui/Text';

export default function SignInScreen() {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function sendCode() {
    const phone = normalizeNigerianPhone(input);
    if (!phone) {
      setError('Enter a valid Nigerian mobile number, e.g. 0803 123 4567.');
      return;
    }

    setError(null);
    setSending(true);
    const { error: otpError } = await supabase.auth.signInWithOtp({ phone });
    setSending(false);

    if (otpError) {
      setError(friendlyAuthError(otpError));
      return;
    }
    router.push({ pathname: '/verify', params: { phone } });
  }

  return (
    <Screen band={<AuthBand title={`Welcome to ${brand.name}`} subtitle={brand.tagline} />}>
      <View style={styles.intro}>
        <Text variant="title2" style={styles.heading}>
          Sign in or create an account
        </Text>
        <Text variant="body" style={styles.muted}>
          Enter your phone number. We will text you a 6-digit code.
        </Text>
      </View>
      <TextField
        label="Phone number"
        icon={Phone}
        value={input}
        onChangeText={(text) => {
          setInput(text);
          if (error) setError(null);
        }}
        placeholder="0803 123 4567"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        returnKeyType="done"
        onSubmitEditing={sendCode}
        error={error}
      />
      <Button title="Send code" onPress={sendCode} loading={sending} disabled={!input.trim()} />
      <Text variant="caption" style={styles.muted}>
        One phone number is one account. You can send packages, deliver, or both.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: spacing.s1, paddingTop: spacing.s2 },
  heading: { color: colors.ink },
  muted: { color: colors.inkMuted },
});
