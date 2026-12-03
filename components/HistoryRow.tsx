import { Pressable, StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/constants/theme';
import { formatNaira } from '@/lib/commission';
import { formatDateTime, historyRowView, stars, type HistoryRole } from '@/lib/history';
import type { HistoryItem } from '@/lib/useHistory';
import { Text } from '@/components/ui/Text';

type HistoryRowProps = {
  item: HistoryItem;
  role: HistoryRole;
  onOpen: (id: string) => void;
};

/** One past order or job: outcome, date, drop-off and price. */
export function HistoryRow({ item, role, onOpen }: HistoryRowProps) {
  const view = historyRowView(role, item.status, item.payment_status);
  return (
    <Pressable accessibilityRole="button" onPress={() => onOpen(item.id)} style={styles.row}>
      <View style={styles.top}>
        <Text style={[styles.outcome, view.tone === 'stopped' ? styles.stopped : null]}>{view.label}</Text>
        <Text style={styles.price}>{formatNaira(item.price_kobo)}</Text>
      </View>
      <Text style={styles.muted}>{formatDateTime(item.created_at)}</Text>
      <Text style={styles.line} numberOfLines={1}>
        To {item.dropoff_address}
      </Text>
      {item.my_score !== null ? (
        <Text style={styles.stars} accessibilityLabel={`You rated ${item.my_score} out of 5`}>
          {stars(item.my_score)}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { backgroundColor: colors.surface, borderRadius: 12, padding: spacing.md, gap: 2 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  outcome: { fontSize: 16, fontWeight: '700', color: colors.success },
  stopped: { color: colors.danger },
  price: { fontSize: 16, fontWeight: '700', color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  line: { fontSize: 14, color: colors.text },
  stars: { fontSize: 16, color: colors.primary },
});
