import { router } from 'expo-router';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

import { kycCardState } from '@/lib/kyc';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useRiderBankAccount } from '@/lib/useRiderBankAccount';
import { useRiderCommission } from '@/lib/useRiderCommission';
import { acceptOffer, declineOffer } from '@/lib/dispatchApi';
import { offerNotifications, signOutAndStopNotifications } from '@/lib/pushDevice';
import { onlineGate } from '@/lib/riderOnline';
import { useOrderBlock } from '@/lib/useDelivery';
import { useBatteryAdvice } from '@/lib/useBatteryAdvice';
import { useActiveJob, useMyOffer } from '@/lib/useDispatch';
import { useMyRiderRating } from '@/lib/useHistory';
import { useActiveOrders } from '@/lib/useOrders';
import { useRiderKyc } from '@/lib/useRiderKyc';
import { useRiderOnline } from '@/lib/useRiderOnline';

/**
 * Everything the signed-in home tabs share: the customer's active orders and
 * the rider's KYC, bank, commission, online sharing and offers.
 *
 * It lives above every screen (mounted once in app/_layout.tsx, around the
 * stack) so going online, location sharing and offer polling keep running while
 * the person moves between tabs or screens or switches between Customer and
 * Rider, and the offer banner can show anywhere. The logic is moved unchanged
 * from the old single home screen (app/index.tsx).
 */
function useHomeDataState() {
  const { session, roles, refresh } = useSession();
  const riderRole = roles.find((r) => r.role === 'rider');
  const kyc = useRiderKyc(!!riderRole);
  const bank = useRiderBankAccount(!!riderRole);
  const commission = useRiderCommission(!!riderRole);
  const isCustomer = roles.some((r) => r.role === 'customer' && r.status === 'active');
  const activeOrders = useActiveOrders(isCustomer);
  const orderBlock = useOrderBlock(isCustomer);
  const [signingOut, setSigningOut] = useState(false);
  const [addingRider, setAddingRider] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const kycState = riderRole ? kycCardState(riderRole.status, kyc.details?.kyc_status ?? null) : null;
  // Only an approved rider with an active rider role, a verified bank account and no
  // commission due gets the online toggle. Uses the last loaded status, so a reload
  // on focus does not stop and restart tracking.
  const verifiedRider = kycState === 'approved' && bank.hasVerified;
  const canGoOnline = verifiedRider && commission.loaded && !commission.isDue;
  // For location sharing: 'unknown' while status is still loading, so a cold start
  // does not stop a running location service.
  const gate = onlineGate({
    riderRoleStatus: riderRole?.status ?? null,
    kyc: { loaded: kyc.loaded, approved: kycState === 'approved' },
    bank: { loaded: bank.loaded, verified: bank.hasVerified },
    commission: { loaded: commission.loaded, due: commission.isDue },
  });
  const reloadKycAfterRefusal = kyc.reload;
  const reloadBankAfterRefusal = bank.reload;
  const reloadCommissionAfterRefusal = commission.reload;
  const onAccessLost = useCallback(() => {
    // The server refused (suspended, rejected, account revoked, commission due, set
    // offline): show the current status.
    refresh();
    reloadKycAfterRefusal();
    reloadBankAfterRefusal();
    reloadCommissionAfterRefusal();
  }, [refresh, reloadKycAfterRefusal, reloadBankAfterRefusal, reloadCommissionAfterRefusal]);
  const online = useRiderOnline(gate, onAccessLost);
  const battery = useBatteryAdvice(online.phase === 'online' && online.mode === 'background');
  const [showDisclosureInfo, setShowDisclosureInfo] = useState(false);
  const activeJob = useActiveJob(kycState === 'approved');
  const riderRating = useMyRiderRating(kycState === 'approved');
  // Offers reach a rider only while the app is open and they are online (no push yet).
  const myOffer = useMyOffer(canGoOnline && online.phase === 'online' && !activeJob.jobId);
  const [offerBusy, setOfferBusy] = useState<'accept' | 'decline' | null>(null);
  const [offerError, setOfferError] = useState<string | null>(null);

  async function respondToOffer(kind: 'accept' | 'decline') {
    const offer = myOffer.offer;
    if (!offer) return;
    setOfferBusy(kind);
    setOfferError(null);
    if (kind === 'accept') {
      const result = await acceptOffer(offer.offer_id);
      setOfferBusy(null);
      myOffer.clear();
      if (result.error !== null) {
        setOfferError(result.error);
        return;
      }
      await activeJob.reload();
      router.push({ pathname: '/job/[id]', params: { id: result.data } });
    } else {
      const result = await declineOffer(offer.offer_id);
      setOfferBusy(null);
      myOffer.clear();
      if (result.error !== null) setOfferError(result.error);
    }
  }

  // Coming back from the KYC or bank form: show the new status. Screens call
  // this from useFocusEffect (it used to run when the old home screen was focused).
  const reloadKyc = kyc.reload;
  const reloadBank = bank.reload;
  const reloadCommission = commission.reload;
  const reloadOrders = activeOrders.reload;
  const reloadJob = activeJob.reload;
  const reloadBlock = orderBlock.reload;
  const reloadRating = riderRating.reload;
  const reloadAll = useCallback(() => {
    reloadKyc();
    reloadBank();
    reloadCommission();
    reloadOrders();
    reloadJob();
    reloadBlock();
    reloadRating();
  }, [reloadKyc, reloadBank, reloadCommission, reloadOrders, reloadJob, reloadBlock, reloadRating]);

  /** Adds the rider role, then opens the KYC form. Returns true when the role was added. */
  async function becomeRider(): Promise<boolean> {
    const userId = session?.user.id;
    if (!userId) return false;
    setAddingRider(true);
    setError(null);
    const { error: insertError } = await supabase.from('user_roles').insert({ user_id: userId, role: 'rider' });
    if (insertError) {
      setAddingRider(false);
      setError('We could not add the rider role. Check your connection and try again.');
      return false;
    }
    await refresh();
    setAddingRider(false);
    router.push('/rider-kyc');
    return true;
  }

  // Going online is when offers start: offer notifications first (once), then go online.
  async function goOnlineAndOfferNotifications() {
    await offerNotifications('rider');
    await online.goOnline();
  }

  async function signOut() {
    setSigningOut(true);
    // Stop sharing location first (best effort; the server also expires stale riders).
    if (online.isOnline) await online.goOffline();
    await signOutAndStopNotifications();
    // The root layout returns the user to sign-in when the session ends.
  }

  return {
    riderRole,
    kyc,
    bank,
    commission,
    isCustomer,
    activeOrders,
    orderBlock,
    signingOut,
    addingRider,
    error,
    kycState,
    verifiedRider,
    canGoOnline,
    online,
    battery,
    showDisclosureInfo,
    setShowDisclosureInfo,
    activeJob,
    riderRating,
    myOffer,
    offerBusy,
    offerError,
    respondToOffer,
    reloadAll,
    becomeRider,
    goOnlineAndOfferNotifications,
    signOut,
  };
}

export type HomeData = ReturnType<typeof useHomeDataState>;

const HomeDataContext = createContext<HomeData | null>(null);

export function HomeDataProvider({ children }: { children: ReactNode }) {
  const value = useHomeDataState();
  return <HomeDataContext.Provider value={value}>{children}</HomeDataContext.Provider>;
}

export function useHomeData(): HomeData {
  const value = useContext(HomeDataContext);
  if (!value) throw new Error('useHomeData must be used inside HomeDataProvider');
  return value;
}
