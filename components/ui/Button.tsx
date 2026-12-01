import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, spacing, touch } from '@/constants/theme';

import { Icon } from './Icon';
import { Text } from './Text';

export type ButtonProps = {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  /** primary: the screen's one next action. secondary: outlined. ghost: text only. danger: destructive. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** `rider` is 56px tall for operational screens read at arm's length. */
  size?: 'default' | 'rider';
  icon?: LucideIcon;
  accessibilityHint?: string;
};

const tones = {
  primary: { bg: colors.adire, fg: colors.onAdire, border: colors.adire },
  secondary: { bg: colors.surface, fg: colors.adire, border: colors.lineStrong },
  ghost: { bg: 'transparent', fg: colors.adire, border: 'transparent' },
  danger: { bg: colors.surface, fg: colors.danger, border: colors.danger },
} as const;

export function Button({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  size = 'default',
  icon,
  accessibilityHint,
}: ButtonProps) {
  const tone = tones[variant];
  const inactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: tone.bg, borderColor: tone.border, minHeight: size === 'rider' ? touch.rider : touch.min },
        pressed && styles.pressed,
        inactive && styles.inactive,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tone.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon icon={icon} size={size === 'rider' ? 24 : 20} color={tone.fg} /> : null}
          <Text style={[styles.text, size === 'rider' && styles.riderText, { color: tone.fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.s4,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.s2 },
  pressed: { opacity: 0.85 },
  inactive: { opacity: 0.5 },
  text: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  riderText: { fontSize: 18, lineHeight: 24 },
});
