import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { colors, spacing } from '@/constants/theme';

type RouteSummaryProps = {
  from: string;
  to: string;
};

/** Pickup and drop-off joined by a rail: a ring for the start, a filled dot for the end. */
export function RouteSummary({ from, to }: RouteSummaryProps) {
  return (
    <View style={styles.box} accessible accessibilityLabel={`From ${from}. To ${to}.`}>
      <View style={styles.rail}>
        <View style={styles.start} />
        <View style={styles.line} />
        <View style={styles.end} />
      </View>
      <View style={styles.stops}>
        <View style={styles.stop}>
          <Text variant="label" style={styles.label}>
            From
          </Text>
          <Text style={styles.address}>{from}</Text>
        </View>
        <View style={styles.stop}>
          <Text variant="label" style={styles.label}>
            To
          </Text>
          <Text style={styles.address}>{to}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', gap: spacing.s3 },
  rail: { width: 12, alignItems: 'center', paddingVertical: 4 },
  start: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.adire, backgroundColor: colors.surface },
  line: { flex: 1, width: 2, backgroundColor: colors.line, marginVertical: 2 },
  end: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.laterite },
  stops: { flex: 1, gap: spacing.s3 },
  stop: { gap: 2 },
  label: { color: colors.inkMuted },
  address: { fontSize: 15, lineHeight: 22, color: colors.ink },
});
