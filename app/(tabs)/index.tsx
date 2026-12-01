import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActiveOrdersCard } from '@/components/ActiveOrdersCard';
import { BankAccountCard } from '@/components/BankAccountCard';
import { Button } from '@/components/Button';
import { CommissionCard } from '@/components/CommissionCard';
import { CurrentJobCard } from '@/components/CurrentJobCard';
import { KycStatusCard } from '@/components/KycStatusCard';
import { LocationDisclosure } from '@/components/LocationDisclosure';
import { ModeSwitch } from '@/components/ModeSwitch';
import { OfferCard } from '@/components/OfferCard';
import { OnlineCard } from '@/components/OnlineCard';
import { OrderBlockBanner } from '@/components/OrderBlockBanner';
import { Screen } from '@/components/Screen';
import { Banner } from '@/components/ui/Banner';
import { Logo } from '@/components/ui/Logo';
import { Text } from '@/components/ui/Text';
import { colors, onDeep, radius, spacing } from '@/constants/theme';
import { useHomeData } from '@/lib/homeData';
import { useMode } from '@/lib/mode';
import { useSession } from '@/lib/session';

/** Home tab: the deep brand band, the Customer/Rider switch, then that side's live state. */
export default function HomeTab() {
  const { profile } = useSession();
  const { mode, available, setMode } = useMode();
  const home = useHomeData();
  const insets = useSafeAreaInsets();

  // Coming back from the KYC or bank form, an order or a job: show the new status.
  const reloadAll = home.reloadAll;
  useFocusEffect(
    useCallback(() => {
      reloadAll();
    }, [reloadAll]),
  );

  const firstName = profile?.full_name?.trim().split(/\s+/)[0] ?? '';

  return (
    <Screen
      inTabs
      band={
        <View style={[styles.band, { paddingTop: insets.top + spacing.s4 }]}>
          <Logo tone="deep" size={24} />
          <Text variant="title1" style={styles.greeting}>
            {firstName ? `Hello, ${firstName}` : 'Hello'}
          </Text>
          {available.length > 1 ? <ModeSwitch mode={mode} onChange={setMode} /> : null}
        </View>
      }
    >
      {mode === 'rider' ? <RiderHome /> : <CustomerHome onSwitchToRider={() => setMode('rider')} />}
    </Screen>
  );
}

function CustomerHome({ onSwitchToRider }: { onSwitchToRider: () => void }) {
  const home = useHomeData();
  const { isCustomer, orderBlock, activeOrders, online } = home;

  return (
    <>
      {!isCustomer ? (
        <Banner
          tone="danger"
          title="Your customer account is suspended"
          message="You can't send packages from this account for now."
        />
      ) : null}

      {/* Offers only show on the Rider side, so say so while online. */}
      {online.phase === 'online' ? (
        <Banner tone="info" title="You're online as a rider" message="Delivery offers show on the Rider side.">
          <Button title="Switch to Rider" variant="secondary" onPress={onSwitchToRider} />
        </Banner>
      ) : null}

      {isCustomer && orderBlock.block ? (
        <OrderBlockBanner
          reason={orderBlock.block.reason}
          onOpen={() => router.push({ pathname: '/order/[id]', params: { id: orderBlock.block!.order_id } })}
        />
      ) : null}

      {isCustomer ? (
        <ActiveOrdersCard
          orders={activeOrders.orders}
          error={activeOrders.error}
          onNewOrder={() => router.push('/order/new')}
          onOpenOrder={(id) => router.push({ pathname: '/order/[id]', params: { id } })}
          blocked={!!orderBlock.block}
        />
      ) : null}
    </>
  );
}

// Same states and order as the old single home screen. Commission and the bank
// account also live on the Money tab; they stay here when they block going online.
function RiderHome() {
  const { roles } = useSession();
  const home = useHomeData();
  const {
    riderRole,
    kyc,
    bank,
    commission,
    kycState,
    verifiedRider,
    canGoOnline,
    online,
    battery,
    showDisclosureInfo,
    setShowDisclosureInfo,
    activeJob,
    myOffer,
    offerBusy,
    offerError,
    respondToOffer,
    goOnlineAndOfferNotifications,
  } = home;

  return (
    <>
      {activeJob.jobId ? (
        <CurrentJobCard onOpen={() => router.push({ pathname: '/job/[id]', params: { id: activeJob.jobId! } })} />
      ) : null}
      {myOffer.offer ? (
        <OfferCard
          offer={myOffer.offer}
          fetchedAt={myOffer.fetchedAt}
          busy={offerBusy}
          error={offerError}
          onAccept={() => respondToOffer('accept')}
          onDecline={() => respondToOffer('decline')}
        />
      ) : offerError ? (
        <Text style={styles.errorText}>{offerError}</Text>
      ) : null}

      {verifiedRider && commission.isDue ? (
        <>
          <CommissionCard state={commission.state} company={commission.company} recentPayments={commission.recentPayments} />
          <BankAccountCard state={bank.state} onOpenForm={() => router.push('/rider-bank')} />
        </>
      ) : verifiedRider && !commission.loaded ? (
        commission.error ? (
          <View style={styles.card}>
            <Text style={styles.errorText}>{commission.error}</Text>
            <Button title="Try again" variant="secondary" onPress={commission.reload} />
          </View>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )
      ) : canGoOnline ? (
        <>
          <OnlineCard
            phase={online.phase}
            access={online.access}
            error={online.error}
            lastSentAt={online.lastSentAt}
            sendFailing={online.sendFailing}
            noFix={online.noFix}
            onToggle={(value) => (value ? goOnlineAndOfferNotifications() : online.goOffline())}
            onFixAccess={online.fixAccess}
            mode={online.mode}
            backgroundOff={online.backgroundOff}
            onShareInBackground={online.shareInBackground}
            onShowDisclosure={() => setShowDisclosureInfo(true)}
            battery={battery.advice}
            onOpenBatterySettings={battery.openSettings}
          />
          <LocationDisclosure visible={online.disclosureOpen} onAnswer={online.answerDisclosure} />
          <LocationDisclosure visible={showDisclosureInfo} infoOnly onAnswer={() => setShowDisclosureInfo(false)} />
        </>
      ) : kycState === 'approved' ? (
        !bank.loaded ? (
          bank.error ? (
            <View style={styles.card}>
              <Text style={styles.errorText}>{bank.error}</Text>
              <Button title="Try again" variant="secondary" onPress={bank.reload} />
            </View>
          ) : (
            <ActivityIndicator color={colors.primary} />
          )
        ) : (
          <BankAccountCard state={bank.state} onOpenForm={() => router.push('/rider-bank')} />
        )
      ) : riderRole ? (
        kyc.loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : kyc.error ? (
          <View style={styles.card}>
            <Text style={styles.errorText}>{kyc.error}</Text>
            <Button title="Try again" variant="secondary" onPress={kyc.reload} />
          </View>
        ) : (
          <>
            <KycStatusCard
              state={kycState ?? 'not_started'}
              rejectionReason={kyc.details?.rejection_reason ?? null}
              submittedAt={kyc.details?.submitted_at ?? null}
              canOrder={roles.some((r) => r.role === 'customer' && r.status === 'active')}
              onOpenForm={() => router.push('/rider-kyc')}
            />
            {/* The bank account can be added (and reviewed) while KYC is under review. */}
            {kycState === 'pending' && bank.loaded ? (
              <BankAccountCard state={bank.state} onOpenForm={() => router.push('/rider-bank')} />
            ) : null}
          </>
        )
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  band: {
    backgroundColor: colors.adireDeep,
    paddingHorizontal: spacing.s4,
    paddingBottom: spacing.s5,
    gap: spacing.s4,
  },
  greeting: { color: onDeep.text },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  errorText: { fontSize: 14, color: colors.danger },
});
