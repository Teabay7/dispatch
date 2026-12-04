import { StyleSheet, View } from 'react-native';

import { PaymentNotice } from '@/components/PaymentNotice';
import { RouteSummary } from '@/components/RouteSummary';
import { Card } from '@/components/ui/Card';
import { StatusPill } from '@/components/ui/StatusPill';
import { Text } from '@/components/ui/Text';
import { colors } from '@/constants/theme';
import { formatNaira } from '@/lib/commission';
import { formatDistance } from '@/lib/orders';
import type { Quote } from '@/lib/ordersApi';

type QuoteCardProps = {
  quote: Quote;
  minutesLeft: number;
};

/** The server's price for the chosen route, how long it is held, and how payment works. */
export function QuoteCard({ quote, minutesLeft }: QuoteCardProps) {
  return (
    <>
      <Card>
        <View style={styles.top}>
          <Text variant="label" style={styles.muted}>
            Delivery price
          </Text>
          <StatusPill
            tone={minutesLeft > 0 ? 'info' : 'danger'}
            label={minutesLeft > 0 ? `Held ${minutesLeft} min` : 'Expired'}
          />
        </View>
        <Text variant="money" style={styles.price}>
          {formatNaira(quote.priceKobo)}
        </Text>
        <Text style={styles.body}>
          {formatDistance(quote.distanceM)}
          {quote.pricedWithFallback
            ? ' (estimated: we could not get the road distance, so this is based on a straight line)'
            : ' by road'}
        </Text>
        <RouteSummary from={quote.pickupAddress} to={quote.dropoffAddress} />
        <Text style={styles.caption}>
          {minutesLeft > 0
            ? `This price is held for ${minutesLeft} more minute${minutesLeft === 1 ? '' : 's'}.`
            : 'This price has expired.'}
        </Text>
      </Card>
      <PaymentNotice />
    </>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  muted: { color: colors.inkMuted },
  price: { fontSize: 34, lineHeight: 40, color: colors.ink },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  caption: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
});
