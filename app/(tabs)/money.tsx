import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { BankAccountCard } from '@/components/BankAccountCard';
import { Button } from '@/components/Button';
import { CommissionCard } from '@/components/CommissionCard';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { colors, radius, spacing } from '@/constants/theme';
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
            <View style={styles.card}>
              <Text style={styles.errorText}>{commission.error}</Text>
              <Button title="Try again" variant="secondary" onPress={commission.reload} />
            </View>
          ) : (
            <SkeletonCard />
          )}
        </>
      ) : null}

      <SectionHeader title="Your bank account" />
      {bank.loaded ? (
        <BankAccountCard state={bank.state} onOpenForm={() => router.push('/rider-bank')} />
      ) : bank.error ? (
        <View style={styles.card}>
          <Text style={styles.errorText}>{bank.error}</Text>
          <Button title="Try again" variant="secondary" onPress={bank.reload} />
        </View>
      ) : (
        <SkeletonCard />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.s4, gap: spacing.s2 },
  errorText: { fontSize: 14, color: colors.danger },
});
