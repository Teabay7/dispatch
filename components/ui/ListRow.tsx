import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, spacing, touch } from '@/constants/theme';

import { Icon } from './Icon';
import { Text } from './Text';

type ListRowProps = {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  /** Shown on the right: a pill, an amount. */
  trailing?: ReactNode;
  onPress?: () => void;
  /** Draws the hairline under the row (off for the last row in a card). */
  divider?: boolean;
};

/** A square row inside a card. Pressable rows get a chevron. */
export function ListRow({ title, subtitle, icon, trailing, onPress, divider = true }: ListRowProps) {
  const content = (
    <View style={[styles.row, divider && styles.divider]}>
      {icon ? <Icon icon={icon} size={20} color={colors.inkMuted} /> : null}
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {trailing ? <View>{trailing}</View> : null}
      {onPress ? <Icon icon={ChevronRight} size={20} color={colors.inkMuted} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => pressed && styles.pressed}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.s3, minHeight: touch.min + 8, paddingVertical: spacing.s2 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  subtitle: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  pressed: { backgroundColor: colors.surfaceSunken },
});
