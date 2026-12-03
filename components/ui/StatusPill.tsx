import { CircleAlert, CircleCheck, CircleX, Info, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';

import { Icon } from './Icon';
import { Text } from './Text';

export type Tone = 'success' | 'warn' | 'danger' | 'info';

/** Every status pairs a colour with an icon and a word, never colour alone. */
export const toneColors: Record<Tone, { fg: string; bg: string; icon: LucideIcon }> = {
  success: { fg: colors.success, bg: colors.successTint, icon: CircleCheck },
  warn: { fg: colors.warn, bg: colors.warnTint, icon: CircleAlert },
  danger: { fg: colors.danger, bg: colors.dangerTint, icon: CircleX },
  info: { fg: colors.adire, bg: colors.adireTint, icon: Info },
};

export function StatusPill({ tone, label }: { tone: Tone; label: string }) {
  const t = toneColors[tone];
  return (
    <View style={[styles.pill, { backgroundColor: t.bg }]}>
      <Icon icon={t.icon} size={16} color={t.fg} />
      <Text style={[styles.text, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.s1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.s2,
    paddingVertical: 2,
  },
  text: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
});
