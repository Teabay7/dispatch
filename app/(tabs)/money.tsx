import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { BankAccountCard } from '@/components/BankAccountCard';
import { Button } from '@/components/Button';
import { CommissionCard } from '@/components/CommissionCard';
import { Screen } from '@/components/Screen';
import { Banner } from '@/components/ui/Banner';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { useHomeData } from '@/lib/homeData';

/**
 * Rider tab: commission owed (with the company account and reference) and the
 * rider's own receiving bank account. Read-only views of the same server state
 * as home; payments are still recorded by an admin, never here.
 */
export default function MoneyTab() {
  const { commission, bank, verifiedRider, reloadAll } = useHomeData();

  useFocusEffect(
    useCallback(() => {
      reloadAll();
    }, [reloadAll]),
  );

  return (
    <Screen inTabs>
      {verifiedRider ? (
        <>
          <SectionHeader title="Commission" />
          {commission.loaded ? (
            <CommissionCard state={commission.state} company={commission.company} recentPayments={commission.recentPayments} />
          ) : commission.error ? (
            <Banner tone="danger" title={commission.error}>
              <Button title="Try again" variant="secondary" onPress={commission.reload} />
            </Banner>
          ) : (
            <SkeletonCard />
          )}
        </>
      ) : null}

      <SectionHeader title="Your bank account" />
      {bank.loaded ? (
        <BankAccountCard state={bank.state} onOpenForm={() => router.push('/rider-bank')} />
      ) : bank.error ? (
        <Banner tone="danger" title={bank.error}>
          <Button title="Try again" variant="secondary" onPress={bank.reload} />
        </Banner>
      ) : (
        <SkeletonCard />
      )}
    </Screen>
  );
}

