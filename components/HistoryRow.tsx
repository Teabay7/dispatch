import { ChevronRight } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { StatusPill } from '@/components/ui/StatusPill';
import { Text } from '@/components/ui/Text';
import { colors, radius, spacing } from '@/constants/theme';
import { formatNaira } from '@/lib/commission';
import { formatDateTime, historyRowView, stars, type HistoryRole } from '@/lib/history';
import type { HistoryItem } from '@/lib/useHistory';

type HistoryRowProps = {
  item: HistoryItem;
  role: HistoryRole;
  onOpen: (id: string) => void;
};

/** One past order or job: outcome, date, drop-off and price. */
export function HistoryRow({ item, role, onOpen }: HistoryRowProps) {
  const view = historyRowView(role, item.status, item.payment_status);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onOpen(item.id)}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.top}>
        <StatusPill tone={view.tone === 'stopped' ? 'danger' : 'success'} label={view.label} />
        <Text style={styles.price}>{formatNaira(item.price_kobo)}</Text>
      </View>
      <View style={styles.bottom}>
        <View style={styles.text}>
          <Text style={styles.address} numberOfLines={1}>
            To {item.dropoff_address}
          </Text>
          <Text style={styles.muted}>{formatDateTime(item.created_at)}</Text>
          {item.my_score !== null ? (
            <Text style={styles.stars} accessibilityLabel={`You rated ${item.my_score} out of 5`}>
              {stars(item.my_score)}
            </Text>
          ) : null}
        </View>
        <Icon icon={ChevronRight} size={20} color={colors.inkMuted} />
      </View>
    </Pressable>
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
  pressed: { backgroundColor: colors.surfaceSunken },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s3 },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: spacing.s3 },
  text: { flex: 1, gap: 2 },
  price: { fontSize: 17, lineHeight: 24, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  address: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: colors.ink },
  muted: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  stars: { fontSize: 16, lineHeight: 22, color: colors.adire },
});
