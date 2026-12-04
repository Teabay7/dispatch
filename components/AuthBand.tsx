import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo } from '@/components/ui/Logo';
import { Text } from '@/components/ui/Text';
import { colors, onDeep, spacing } from '@/constants/theme';

type AuthBandProps = {
  title: string;
  /** One or two sentences under the title. */
  subtitle?: ReactNode;
};

/**
 * The deep brand band at the top of sign-in, code and onboarding: logo, title,
 * subtitle. The same band style as the Home tab, so signing in leads into the app.
 * It replaces the stack header, so it clears the status bar itself.
 */
export function AuthBand({ title, subtitle }: AuthBandProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.band, { paddingTop: insets.top + spacing.s5 }]}>
      <Logo tone="deep" size={28} />
      <View style={styles.text}>
        <Text variant="title1" style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="bodyLg" style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    backgroundColor: colors.adireDeep,
    paddingHorizontal: spacing.s4,
    paddingBottom: spacing.s6,
    gap: spacing.s6,
  },
  text: { gap: spacing.s2 },
  title: { color: onDeep.text },
  subtitle: { color: onDeep.textMuted },
});
