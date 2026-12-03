import { StyleSheet, View, type DimensionValue } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';

/** A still block shaped like the content that is loading. No shimmer: cheap on low-end phones. */
export function Skeleton({ width = '100%', height = 16 }: { width?: DimensionValue; height?: number }) {
  return <View style={[styles.block, { width, height }]} />;
}

/** A card-shaped placeholder for lists. */
export function SkeletonCard() {
  return (
    <View style={styles.card} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <Skeleton width="60%" height={18} />
      <Skeleton width="90%" />
      <Skeleton width="40%" />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: colors.surfaceSunken, borderRadius: radius.sm },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    padding: spacing.s4,
    gap: spacing.s3,
  },
});
