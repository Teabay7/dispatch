import { Star } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { colors, radius, spacing } from '@/constants/theme';
import { ratingSummaryText, stars } from '@/lib/history';
import type { RiderRatingSummary } from '@/lib/ratingsApi';

type RiderHistoryCardProps = {
  summary: RiderRatingSummary | null;
  /** Shows a "Your jobs" button; left out where the list is already on screen. */
  onOpenJobs?: () => void;
};

/** The rider's own rating (average from 3 ratings) and a way into their past jobs. */
export function RiderHistoryCard({ summary, onOpenJobs }: RiderHistoryCardProps) {
  const average = summary?.average ?? null;
  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.iconTile}>
          <Icon icon={Star} size={24} color={colors.adire} />
        </View>
        <View style={styles.text}>
          <Text variant="label" style={styles.muted}>
            Your rating
          </Text>
          {average !== null ? (
            <Text style={styles.stars} accessibilityLabel={`${average} out of 5`}>
              {stars(average)}
            </Text>
          ) : null}
          {summary ? <Text style={styles.body}>{ratingSummaryText(summary.average, summary.rating_count)}</Text> : null}
        </View>
      </View>
      {onOpenJobs ? <Button title="Your jobs" variant="secondary" onPress={onOpenJobs} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.s3 },
  iconTile: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.adireTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
  muted: { color: colors.inkMuted },
  stars: { fontSize: 22, lineHeight: 28, color: colors.adire },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
});
