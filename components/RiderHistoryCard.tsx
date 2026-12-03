import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { colors, spacing } from '@/constants/theme';
import { ratingSummaryText, stars } from '@/lib/history';
import type { RiderRatingSummary } from '@/lib/ratingsApi';
import { Text } from '@/components/ui/Text';

type RiderHistoryCardProps = {
  summary: RiderRatingSummary | null;
  /** Shows a "Your jobs" button; left out where the list is already on screen. */
  onOpenJobs?: () => void;
};

/** The rider's own rating (average from 3 ratings) and a way into their past jobs. */
export function RiderHistoryCard({ summary, onOpenJobs }: RiderHistoryCardProps) {
  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>Your rating</Text>
      {summary?.average !== null && summary?.average !== undefined ? (
        <Text style={styles.stars}>{stars(summary.average)}</Text>
      ) : null}
      {summary ? <Text style={styles.body}>{ratingSummaryText(summary.average, summary.rating_count)}</Text> : null}
      {onOpenJobs ? <Button title="Your jobs" variant="secondary" onPress={onOpenJobs} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 12, padding: spacing.md, gap: spacing.sm },
  eyebrow: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  stars: { fontSize: 24, color: colors.primary },
  body: { fontSize: 15, color: colors.text },
});
