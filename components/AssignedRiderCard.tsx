import { Bike, Landmark, MapPin, Navigation } from 'lucide-react-native';
import { Linking, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Text } from '@/components/ui/Text';
import { colors, radius, spacing } from '@/constants/theme';
import { mapsUrl, riderLocationLine } from '@/lib/dispatch';
import type { AssignedRiderLocation, OrderRider } from '@/lib/dispatchApi';
import type { OrderStatus } from '@/lib/orders';

type AssignedRiderCardProps = {
  rider: OrderRider;
  location: AssignedRiderLocation | null;
  status: OrderStatus;
};

/** The customer's view of the assigned rider. Bank details appear only while payment is due. */
export function AssignedRiderCard({ rider, location, status }: AssignedRiderCardProps) {
  const now = Date.now();
  return (
    <>
      <SectionHeader title="Your rider" />
      <Card>
        <View style={styles.header}>
          <View style={styles.avatar}>
            <Icon icon={Bike} size={24} color={colors.adire} />
          </View>
          <View style={styles.headerText}>
            <Text variant="headline" style={styles.ink}>
              {rider.rider_name}
            </Text>
            <Text style={styles.body}>
              {rider.bike_colour} {rider.bike_make_model}
            </Text>
          </View>
        </View>

        <View style={styles.plate}>
          <Text variant="label" style={styles.muted}>
            Plate
          </Text>
          <Text variant="code" style={styles.ink}>
            {rider.plate_number}
          </Text>
        </View>
        <Text style={styles.caption}>Check the plate number before you hand over the package.</Text>

        {location ? (
          <View style={styles.location}>
            <View style={styles.locationLine}>
              <Icon icon={MapPin} size={20} color={colors.inkMuted} />
              <Text style={[styles.body, styles.flex]}>{riderLocationLine(location, status, now)}</Text>
            </View>
            <Button
              title="Open the rider's location in Maps"
              icon={Navigation}
              variant="secondary"
              onPress={() => Linking.openURL(mapsUrl(location.lat, location.lng))}
            />
          </View>
        ) : (
          <Text style={styles.caption}>The rider's location will show here when their app sends it.</Text>
        )}
      </Card>

      {rider.account_number ? (
        <Card tone="tint">
          <View style={styles.bankTitle}>
            <Icon icon={Landmark} size={20} color={colors.adire} />
            <Text variant="headline" style={styles.ink}>
              Pay the rider by bank transfer
            </Text>
          </View>
          <View style={styles.bankBox}>
            <Text style={styles.body}>{rider.bank_name}</Text>
            <Text style={styles.accountNumber} selectable accessibilityLabel={`Account number ${rider.account_number.split('').join(' ')}`}>
              {rider.account_number}
            </Text>
            <Text style={[styles.body, styles.bold]}>{rider.account_name}</Text>
          </View>
          <Text style={styles.body}>Pay only into this account, and only when the rider is with you.</Text>
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.s3 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.adireTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1, gap: 2 },
  ink: { color: colors.ink },
  muted: { color: colors.inkMuted },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  bold: { fontWeight: '700' },
  caption: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  flex: { flex: 1 },
  plate: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceSunken,
    borderRadius: radius.md,
    paddingHorizontal: spacing.s3,
    paddingVertical: spacing.s2,
  },
  location: { gap: spacing.s3 },
  locationLine: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s2 },
  bankTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.s2 },
  bankBox: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.s4, gap: spacing.s1 },
  accountNumber: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: 2,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
});
