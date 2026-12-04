import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Package, RotateCw, UserRound } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import { AssignedRiderCard } from '@/components/AssignedRiderCard';
import { Button } from '@/components/Button';
import { CustomerPaymentCard } from '@/components/CustomerPaymentCard';
import { PaymentNotice } from '@/components/PaymentNotice';
import { RatingCard } from '@/components/RatingCard';
import { RouteSummary } from '@/components/RouteSummary';
import { Screen } from '@/components/Screen';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';
import { ListRow } from '@/components/ui/ListRow';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { StatusPill } from '@/components/ui/StatusPill';
import { Timeline } from '@/components/ui/Timeline';
import { colors, spacing } from '@/constants/theme';
import { formatNaira } from '@/lib/commission';
import { customerCancelMode, customerCancelWarning } from '@/lib/dispatch';
import { retryDispatch } from '@/lib/dispatchApi';
import {
  canCustomerCancel,
  formatDistance,
  isActiveStatus,
  ORDER_STEPS,
  orderProgress,
  orderStatusPill,
  orderStatusView,
} from '@/lib/orders';
import { cancelOrder } from '@/lib/ordersApi';
import { useAssignedRider } from '@/lib/useDispatch';
import { formatNigerianPhone } from '@/lib/phone';
import { useOrder } from '@/lib/useOrders';
import { Text } from '@/components/ui/Text';

export default function OrderStatusScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { order, contact, loaded, error, reload } = useOrder(id);
  const assigned = useAssignedRider(id, order?.status);
  const [cancelling, setCancelling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  if (!loaded) {
    return (
      <Screen>
        <SkeletonCard />
        <SkeletonCard />
      </Screen>
    );
  }

  if (!order) {
    return (
      <Screen>
        <Banner tone="danger" title={error ?? 'We could not find this order.'} />
        <Button title="Back to home" variant="secondary" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const view = orderStatusView(order.status);
  const pill = orderStatusPill(order.status);
  const progress = orderProgress(order.status);

  async function doCancel() {
    if (!order) return;
    setCancelling(true);
    setActionError(null);
    const result = await cancelOrder(order.id);
    setCancelling(false);
    if (result.error) setActionError(result.error);
    await reload();
  }

  function askCancel() {
    if (!order) return;
    Alert.alert('Cancel this order?', customerCancelWarning(customerCancelMode(order.status)), [
      { text: 'Keep order', style: 'cancel' },
      { text: 'Cancel order', style: 'destructive', onPress: doCancel },
    ]);
  }

  async function doRetry() {
    if (!order) return;
    setRetrying(true);
    setActionError(null);
    const result = await retryDispatch(order.id);
    setRetrying(false);
    if (result.error !== null) setActionError(result.error);
    await reload();
  }

  const cancelMode = customerCancelMode(order.status);

  return (
    <Screen>
      {progress === null ? (
        <Banner tone={pill.tone === 'warn' ? 'warn' : 'danger'} title={view.title} message={view.body}>
          {order.status === 'no_rider_found' ? (
            <Button title="Search again" icon={RotateCw} onPress={doRetry} loading={retrying} />
          ) : null}
        </Banner>
      ) : (
        <Card>
          <View style={styles.statusTop}>
            <StatusPill tone={pill.tone} label={pill.label} />
            {view.tone === 'waiting' ? <ActivityIndicator color={colors.adire} /> : null}
          </View>
          <View style={styles.statusText}>
            <Text variant="title2" style={styles.title} accessibilityRole="header">
              {view.title}
            </Text>
            <Text style={styles.body}>{view.body}</Text>
          </View>
          <Timeline steps={[...ORDER_STEPS]} current={progress} />
        </Card>
      )}

      {assigned.rider ? (
        <AssignedRiderCard rider={assigned.rider} location={assigned.location} status={order.status} />
      ) : null}

      <CustomerPaymentCard
        orderId={order.id}
        status={order.status}
        paymentStatus={order.payment_status}
        reportedPaidAt={order.customer_reported_paid_at}
        priceKobo={order.price_kobo}
        paymentReference={order.payment_reference}
        onChanged={reload}
      />

      <RatingCard orderId={order.id} status={order.status} paymentStatus={order.payment_status} />

      <SectionHeader title="Delivery details" />
      <Card>
        <View style={styles.priceRow}>
          <Text variant="money" style={styles.title}>
            {formatNaira(order.price_kobo)}
          </Text>
          {order.distance_m ? (
            <Text style={styles.caption}>
              {formatDistance(order.distance_m)}
              {order.priced_with_fallback ? ' (estimated distance)' : ' by road'}
            </Text>
          ) : null}
        </View>
        <RouteSummary from={order.pickup_address} to={order.dropoff_address} />
        {order.package_description || contact ? (
          <View>
            {order.package_description ? (
              <ListRow
                icon={Package}
                title={order.package_description}
                subtitle="Package"
                divider={!!contact}
              />
            ) : null}
            {contact ? (
              <ListRow
                icon={UserRound}
                title={contact.receiver_name}
                subtitle={`Receiver · ${formatNigerianPhone(contact.receiver_phone)}`}
                divider={false}
              />
            ) : null}
          </View>
        ) : null}
      </Card>

      {isActiveStatus(order.status) ? <PaymentNotice /> : null}

      {canCustomerCancel(order.status) ? (
        <>
          <Button title="Cancel order" variant="danger" onPress={askCancel} loading={cancelling} />
          <Text style={styles.caption}>{customerCancelWarning(cancelMode)}</Text>
        </>
      ) : cancelMode === 'support_only' ? (
        <Text style={styles.caption}>{customerCancelWarning(cancelMode)}</Text>
      ) : null}
      {actionError ? <Banner tone="danger" title={actionError} /> : null}
      {error ? <Banner tone="danger" title={error} /> : null}
      <Button title="Back to home" variant="ghost" onPress={() => router.replace('/')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  statusTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusText: { gap: spacing.s1 },
  title: { color: colors.ink },
  body: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
  priceRow: { gap: 2 },
  caption: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
});
