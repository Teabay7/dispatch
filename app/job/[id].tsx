import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Navigation, Package, PhoneCall, UserRound } from 'lucide-react-native';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { RiderPaymentPanel } from '@/components/RiderPaymentPanel';
import { RouteSummary } from '@/components/RouteSummary';
import { Screen } from '@/components/Screen';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { ListRow } from '@/components/ui/ListRow';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { StatusPill } from '@/components/ui/StatusPill';
import { Timeline } from '@/components/ui/Timeline';
import { colors, radius, spacing, touch } from '@/constants/theme';
import { formatNaira } from '@/lib/commission';
import {
  JOB_STEPS,
  jobProgress,
  jobStatusPill,
  jobStep,
  mapsUrl,
  nextJobAction,
  RIDER_CANCEL_REASONS,
  riderCanCancel,
  type JobStep,
  type RiderCancelReason,
} from '@/lib/dispatch';
import { riderDeliveryStep, type PaymentStatus, type RiderDeliveryStep } from '@/lib/delivery';
import { getContactDetails, markArrived, markPickedUp, riderCancelJob, type ContactDetails } from '@/lib/dispatchApi';
import { formatDistance, type OrderStatus } from '@/lib/orders';
import { formatNigerianPhone } from '@/lib/phone';
import { supabase } from '@/lib/supabase';
import { Text } from '@/components/ui/Text';

type Job = {
  id: string;
  status: OrderStatus;
  arrived_pickup_at: string | null;
  pickup_address: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_address: string;
  dropoff_lat: number;
  dropoff_lng: number;
  package_description: string | null;
  price_kobo: number;
  distance_m: number | null;
  payment_status: PaymentStatus;
  customer_reported_paid_at: string | null;
  payment_reference: string | null;
};

const COLUMNS =
  'id, status, arrived_pickup_at, pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng, package_description, price_kobo, distance_m, payment_status, customer_reported_paid_at, payment_reference';

export default function RiderJobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [job, setJob] = useState<Job | null>(null);
  const [contact, setContact] = useState<ContactDetails | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choosingReason, setChoosingReason] = useState(false);

  // RLS: a rider can read an order only while it is assigned to them.
  const reload = useCallback(async () => {
    if (!id) return;
    const { data } = await supabase.from('orders').select(COLUMNS).eq('id', id).maybeSingle();
    setJob(data ?? null);
    const step = data ? jobStep(data.status, data.arrived_pickup_at) : 'ended';
    if (step !== 'ended') {
      const c = await getContactDetails(id);
      setContact(c.error === null ? c.data : null);
    } else {
      setContact(null);
    }
    setLoaded(true);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  useEffect(() => {
    const timer = setInterval(reload, 15_000);
    return () => clearInterval(timer);
  }, [reload]);

  if (!loaded) {
    return (
      <Screen>
        <SkeletonCard />
        <SkeletonCard />
      </Screen>
    );
  }

  if (!job) {
    return (
      <Screen>
        <Banner tone="warn" title="This job is no longer assigned to you." />
        <Button title="Back to home" variant="secondary" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const step = jobStep(job.status, job.arrived_pickup_at);
  const delivery = riderDeliveryStep(job.status, job.payment_status);
  const action = nextJobAction(step);
  const progress = jobProgress(step, delivery);
  const pill = jobStatusPill(step, job.status);

  async function doAction() {
    if (!job || !action) return;
    setBusy(true);
    setError(null);
    const result = action.kind === 'arrive' ? await markArrived(job.id) : await markPickedUp(job.id);
    setBusy(false);
    if (result.error !== null) setError(result.error);
    await reload();
  }

  function confirmCancel(reason: RiderCancelReason) {
    Alert.alert(
      'Cancel this job?',
      'This counts against your rider account. After several cancellations, Dispatch reviews your account. The order goes back to other riders.',
      [
        { text: 'Keep the job', style: 'cancel' },
        {
          text: 'Cancel job',
          style: 'destructive',
          onPress: async () => {
            if (!job) return;
            setBusy(true);
            setError(null);
            const result = await riderCancelJob(job.id, reason);
            setBusy(false);
            if (result.error !== null) {
              setError(result.error);
              return;
            }
            router.replace('/');
          },
        },
      ],
    );
  }

  function call(phone: string | null) {
    if (phone) Linking.openURL(`tel:+${phone.replace(/^\+/, '')}`);
  }

  return (
    <Screen>
      <Card>
        <View style={styles.header}>
          <Text variant="label" style={styles.muted}>
            Your job
          </Text>
          <StatusPill tone={pill.tone} label={pill.label} />
        </View>
        <Text variant="title2" style={styles.ink} accessibilityRole="header">
          {jobTitle(step, delivery, job.status)}
        </Text>
        {progress !== null ? <Timeline steps={[...JOB_STEPS]} current={progress} /> : null}
        <View style={styles.fare}>
          <Text variant="money" style={styles.ink}>
            {formatNaira(job.price_kobo)}
          </Text>
          {job.distance_m ? <Text style={styles.caption}>Trip {formatDistance(job.distance_m)}</Text> : null}
        </View>
      </Card>

      {action ? <Button title={action.label} size="rider" onPress={doAction} loading={busy} /> : null}

      <SectionHeader title="Route" />
      <Card>
        <RouteSummary from={job.pickup_address} to={job.dropoff_address} labels={['Pickup', 'Drop-off']} />
        <View style={styles.mapButtons}>
          <Button
            title="Open pickup in Maps"
            icon={Navigation}
            variant="secondary"
            onPress={() => Linking.openURL(mapsUrl(job.pickup_lat, job.pickup_lng))}
          />
          <Button
            title="Open drop-off in Maps"
            icon={Navigation}
            variant="secondary"
            onPress={() => Linking.openURL(mapsUrl(job.dropoff_lat, job.dropoff_lng))}
          />
        </View>
        {job.package_description ? (
          <ListRow icon={Package} title={job.package_description} subtitle="Package" divider={false} />
        ) : null}
      </Card>

      {contact ? (
        <>
          <SectionHeader title="Contacts" />
          <Card>
            <ContactLine
              role="Customer"
              name={contact.customer_name ?? 'Customer'}
              phone={contact.customer_phone}
              onCall={call}
              divider
            />
            <ContactLine
              role="Receiver"
              name={contact.receiver_name ?? 'Receiver'}
              phone={contact.receiver_phone}
              onCall={call}
            />
          </Card>
        </>
      ) : null}

      <RiderPaymentPanel
        orderId={job.id}
        status={job.status}
        paymentStatus={job.payment_status}
        reportedPaidAt={job.customer_reported_paid_at}
        priceKobo={job.price_kobo}
        paymentReference={job.payment_reference}
        onChanged={reload}
      />
      {job.status === 'delivered' || job.status === 'completed' ? (
        <Banner
          tone="success"
          title="Delivered"
          message={`You keep the full ${formatNaira(job.price_kobo)}; this trip counts towards your commission cycle.`}
        >
          <Button title="Back to home" onPress={() => router.replace('/')} />
        </Banner>
      ) : job.status === 'payment_failed' ? (
        <Banner
          tone="danger"
          title="Marked unpaid"
          message="Take the package back to the pickup point. If the customer pays later, Dispatch will record it."
        >
          <Button title="Back to home" onPress={() => router.replace('/')} />
        </Banner>
      ) : null}
      {error ? <Banner tone="danger" title={error} /> : null}

      {riderCanCancel(step) ? (
        choosingReason ? (
          <Card tone="sunken">
            <Text variant="headline" style={styles.ink}>
              Why are you cancelling?
            </Text>
            <View>
              {RIDER_CANCEL_REASONS.map((r, i) => (
                <ListRow
                  key={r.code}
                  title={r.label}
                  onPress={busy ? undefined : () => confirmCancel(r.code)}
                  divider={i < RIDER_CANCEL_REASONS.length - 1}
                />
              ))}
            </View>
            <Button title="Back" variant="ghost" onPress={() => setChoosingReason(false)} />
          </Card>
        ) : (
          <Button title="Cancel this job" variant="danger" onPress={() => setChoosingReason(true)} disabled={busy} />
        )
      ) : step === 'picked_up' ? (
        <Text style={styles.caption}>After pickup, only Dispatch support can cancel this job.</Text>
      ) : null}
    </Screen>
  );
}

function jobTitle(step: JobStep, delivery: RiderDeliveryStep, status: OrderStatus): string {
  if (step === 'accepted') return 'Go to the pickup';
  if (step === 'arrived') return 'Collect the package';
  if (step === 'picked_up') {
    if (delivery === 'awaiting_payment') return 'Collect the payment';
    if (delivery === 'handover') return 'Hand over the package';
    return 'Deliver the package';
  }
  if (status === 'delivered' || status === 'completed') return 'Delivered';
  if (status === 'payment_failed') return 'Not delivered: unpaid';
  return 'Job ended';
}

type ContactLineProps = {
  role: string;
  name: string;
  phone: string | null;
  onCall: (p: string | null) => void;
  divider?: boolean;
};

function ContactLine({ role, name, phone, onCall, divider = false }: ContactLineProps) {
  return (
    <View style={[styles.contact, divider && styles.contactDivider]}>
      <Icon icon={UserRound} size={20} color={colors.inkMuted} />
      <View style={styles.contactText}>
        <Text style={styles.contactName}>{name}</Text>
        <Text style={styles.caption}>
          {role}
          {phone ? ` · ${formatNigerianPhone(phone)}` : ''}
        </Text>
      </View>
      {phone ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Call ${role.toLowerCase()}`}
          onPress={() => onCall(phone)}
          style={({ pressed }) => [styles.callButton, pressed && styles.pressed]}
        >
          <Icon icon={PhoneCall} size={20} color={colors.onAdire} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ink: { color: colors.ink },
  muted: { color: colors.inkMuted },
  caption: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  fare: { gap: 2 },
  mapButtons: { gap: spacing.s2 },
  contact: { flexDirection: 'row', alignItems: 'center', gap: spacing.s3, minHeight: touch.rider, paddingVertical: spacing.s2 },
  contactDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  contactText: { flex: 1, gap: 2 },
  contactName: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.ink },
  callButton: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.full,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.85 },
});
