import { MapPin, Route, Timer } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { ProgressBar } from '@/components/ProgressBar';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { colors, radius, spacing } from '@/constants/theme';
import { formatNaira } from '@/lib/commission';
import { distanceFromYou, formatCountdown, offerSecondsLeft } from '@/lib/dispatch';
import type { Offer } from '@/lib/dispatchApi';
import { formatDistance } from '@/lib/orders';

type OfferCardProps = {
  offer: Offer;
  fetchedAt: number;
  busy: 'accept' | 'decline' | null;
  error: string | null;
  onAccept: () => void;
  onDecline: () => void;
};

/** An incoming offer: area and distance only (no address until accepted). */
export function OfferCard({ offer, fetchedAt, busy, error, onAccept, onDecline }: OfferCardProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const secondsLeft = offerSecondsLeft(offer.seconds_left, fetchedAt, now);

  // The bar empties from the time left when this offer first showed.
  const startSeconds = useRef({ id: offer.offer_id, seconds: Math.max(1, offer.seconds_left) });
  if (startSeconds.current.id !== offer.offer_id) {
    startSeconds.current = { id: offer.offer_id, seconds: Math.max(1, offer.seconds_left) };
  }
  const urgent = secondsLeft <= 10;

  return (
    <Card floating style={styles.card}>
      <View accessibilityLiveRegion="polite" style={styles.inner}>
        <View style={styles.header}>
          <Text variant="label" style={styles.eyebrow}>
            New delivery request
          </Text>
          <View style={[styles.countdown, urgent && styles.countdownUrgent]}>
            <Icon icon={Timer} size={16} color={urgent ? colors.danger : colors.adire} />
            <Text style={[styles.countdownText, urgent && styles.urgentText]}>{formatCountdown(secondsLeft)}</Text>
          </View>
        </View>
        <ProgressBar progress={secondsLeft / startSeconds.current.seconds} />

        <View style={styles.fare}>
          <Text variant="money" style={styles.price}>
            {formatNaira(offer.price_kobo)}
          </Text>
          <Text style={styles.caption}>You keep the full fare. The customer pays you at delivery.</Text>
        </View>

        <View style={styles.facts}>
          <View style={styles.fact}>
            <Icon icon={MapPin} size={20} color={colors.inkMuted} />
            <Text style={styles.factText}>
              Pickup in {offer.area_name}, {distanceFromYou(offer.distance_to_pickup_m, offer.direction)}
            </Text>
          </View>
          {offer.trip_distance_m ? (
            <View style={styles.fact}>
              <Icon icon={Route} size={20} color={colors.inkMuted} />
              <Text style={styles.factText}>Trip: {formatDistance(offer.trip_distance_m)}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.caption}>You will see the exact addresses after you accept.</Text>

        {error ? <Banner tone="danger" title={error} /> : null}
        <View style={styles.actions}>
          <View style={styles.action}>
            <Button
              title="Decline"
              variant="secondary"
              size="rider"
              onPress={onDecline}
              loading={busy === 'decline'}
              disabled={busy !== null}
            />
          </View>
          <View style={styles.action}>
            <Button
              title="Accept"
              size="rider"
              onPress={onAccept}
              loading={busy === 'accept'}
              disabled={busy !== null || secondsLeft === 0}
            />
          </View>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 2, borderColor: colors.adire },
  inner: { gap: spacing.s3 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { color: colors.adire },
  countdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s1,
    backgroundColor: colors.adireTint,
    borderRadius: radius.full,
    paddingHorizontal: spacing.s3,
    paddingVertical: spacing.s1,
  },
  countdownUrgent: { backgroundColor: colors.dangerTint },
  countdownText: { fontSize: 18, lineHeight: 24, fontWeight: '800', color: colors.adire, fontVariant: ['tabular-nums'] },
  urgentText: { color: colors.danger },
  fare: { gap: 2 },
  price: { fontSize: 34, lineHeight: 40, color: colors.ink },
  facts: { gap: spacing.s2 },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.s2 },
  factText: { flex: 1, fontSize: 16, lineHeight: 22, color: colors.ink },
  caption: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  actions: { flexDirection: 'row', gap: spacing.s3 },
  action: { flex: 1 },
});
