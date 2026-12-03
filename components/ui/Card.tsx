import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radius, shadow, spacing } from '@/constants/theme';

type CardProps = {
  children: ReactNode;
  /** `floating` adds the card shadow, only for cards over a coloured band. */
  floating?: boolean;
  /** `sunken` is a well inside a card. `tint` is the adire info wash. */
  tone?: 'surface' | 'sunken' | 'tint';
  style?: ViewStyle;
};

/** Content block on `ground`: surface fill, hairline border, radius-lg. */
export function Card({ children, floating = false, tone = 'surface', style }: CardProps) {
  return (
    <View style={[styles.card, tone !== 'surface' && toneStyles[tone], floating && shadow.card, style]}>{children}</View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    padding: spacing.s4,
    gap: spacing.s3,
  },
});

const toneStyles = StyleSheet.create({
  sunken: { backgroundColor: colors.surfaceSunken, borderColor: colors.surfaceSunken },
  tint: { backgroundColor: colors.adireTint, borderColor: colors.adireTint },
});
