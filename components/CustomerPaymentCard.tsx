import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { DisputeForm } from '@/components/DisputeForm';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';
import { colors, radius, spacing } from '@/constants/theme';
import { formatNaira } from '@/lib/commission';
import { customerPaymentView, disputeLine, formatClock, type DisputeSummary, type PaymentStatus } from '@/lib/delivery';
import {
  getDeliveryPin,
  getOrderDispute,
  getOrderReceipt,
  reportPaymentSent,
  type Receipt,
} from '@/lib/deliveryApi';
import type { OrderStatus } from '@/lib/orders';
import { Text } from '@/components/ui/Text';

type CustomerPaymentCardProps = {
  orderId: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  reportedPaidAt: string | null;
  priceKobo: number;
  paymentReference: string | null;
  onChanged: () => void;
};

/** Payment due, "I've paid", the delivery PIN, the receipt, and payment problems. */
export function CustomerPaymentCard(props: CustomerPaymentCardProps) {
  const { orderId, status, paymentStatus, reportedPaidAt, priceKobo, paymentReference, onChanged } = props;
  const view = customerPaymentView(status, paymentStatus, reportedPaidAt);
  const [pin, setPin] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [dispute, setDispute] = useState<DisputeSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (view === 'none') return;
    const d = await getOrderDispute(orderId);
    setDispute(d.error === null ? d.data : null);
    if (view === 'paid_handover') {
      const p = await getDeliveryPin(orderId);
      setPin(p.error === null ? p.data : null);
    }
    if (view === 'delivered') {
      const r = await getOrderReceipt(orderId);
      setReceipt(r.error === null ? r.data : null);
    }
  }, [orderId, view]);

  // Reload whenever the order moves on (the screen polls the order itself).
  useEffect(() => {
    load();
  }, [load, status, paymentStatus, reportedPaidAt]);

  if (view === 'none') return null;

  function askReportPaid() {
    Alert.alert(
      'Have you paid?',
      `Only tap this after your transfer of ${formatNaira(priceKobo)} has gone through. The rider still checks their own bank before handing over.`,
      [
        { text: 'Not yet', style: 'cancel' },
        {
          text: "I've paid",
          onPress: async () => {
            setBusy(true);
            setError(null);
            const result = await reportPaymentSent(orderId);
            setBusy(false);
            if (result.error !== null) setError(result.error);
            onChanged();
          },
        },
      ],
    );
  }

  const line = disputeLine(dispute, 'customer');

  return (
    <Card tone={view === 'pay_now' ? 'tint' : 'surface'}>
      {view === 'pay_now' || view === 'reported' ? (
        <>
          <Text variant="label" style={styles.eyebrow}>Payment due</Text>
          <Text variant="money" style={styles.amount}>{formatNaira(priceKobo)}</Text>
          <Text style={styles.body}>
            Transfer this amount to the rider's account shown above.
            {paymentReference ? (
              <>
                {' '}Write <Text style={styles.strong}>{paymentReference}</Text> in the transfer note.
              </>
            ) : null}
          </Text>
          {view === 'pay_now' ? (
            <Button title="I've paid" onPress={askReportPaid} loading={busy} />
          ) : (
            <Text style={styles.body}>
              You said you paid at {formatClock(reportedPaidAt!)}. Waiting for the rider to confirm it in their bank app.
            </Text>
          )}
          <Text style={styles.muted}>The rider hands over the package only after they see your payment.</Text>
        </>
      ) : null}

      {view === 'paid_handover' ? (
        <>
          <Text variant="label" style={styles.eyebrow}>Payment confirmed</Text>
          <View style={styles.pinBox}>
            <Text style={styles.pinLabel}>Delivery PIN</Text>
            <Text style={styles.pin} selectable>
              {pin ?? '····'}
            </Text>
          </View>
          <Text style={styles.muted}>
            Give this PIN to the receiver. The rider needs it to hand over the package. Never share it before your payment
            is confirmed.
          </Text>
        </>
      ) : null}

      {view === 'delivered' ? (
        <>
          <Text variant="label" style={styles.eyebrow}>Receipt</Text>
          <Text variant="money" style={styles.amount}>{formatNaira(priceKobo)}</Text>
          {receipt ? (
            <>
              <Text style={styles.body}>
                Paid to {receipt.account_name ?? receipt.rider_name}
                {receipt.bank_name ? ` · ${receipt.bank_name} ${receipt.account_masked ?? ''}` : ''}
              </Text>
              <Text style={styles.body}>
                Rider {receipt.rider_name} · {receipt.plate_number}
              </Text>
              {receipt.payment_confirmed_at ? (
                <Text style={styles.muted}>
                  Payment confirmed at {formatClock(receipt.payment_confirmed_at)}
                  {receipt.payment_confirmed_by === 'admin' ? ' by Dispatch' : ' by the rider'}
                </Text>
              ) : null}
              <Text style={styles.muted}>Reference {receipt.payment_reference}</Text>
            </>
          ) : null}
        </>
      ) : null}

      {view === 'refused' ? (
        <>
          <Text variant="label" style={styles.eyebrow}>Not delivered</Text>
          <Text style={styles.body}>
            {paymentStatus === 'paid'
              ? 'Dispatch confirmed your payment after the rider marked the order unpaid.'
              : 'The rider marked this order unpaid and kept the package. If you did pay, report a payment problem.'}
          </Text>
        </>
      ) : null}

      {line ? <Text style={styles.body}>{line}</Text> : null}
      {error ? <Banner tone="danger" title={error} /> : null}
      {dispute?.can_raise ? (
        <DisputeForm
          orderId={orderId}
          role="customer"
          onDone={() => {
            load();
            onChanged();
          }}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  eyebrow: { color: colors.inkMuted },
  amount: { color: colors.ink },
  pinBox: {
    backgroundColor: colors.adireTint,
    borderRadius: radius.md,
    paddingVertical: spacing.s4,
    alignItems: 'center',
    gap: spacing.s1,
  },
  pinLabel: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.adire },
  pin: {
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '800',
    letterSpacing: 8,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  strong: { fontWeight: '700' },
  muted: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
});
