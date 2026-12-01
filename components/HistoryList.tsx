import { router, useFocusEffect } from 'expo-router';
import { History } from 'lucide-react-native';
import { useCallback } from 'react';
import { StyleSheet } from 'react-native';

import { Button } from '@/components/Button';
import { HistoryRow } from '@/components/HistoryRow';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { colors } from '@/constants/theme';
import { emptyHistoryMessage, type HistoryRole } from '@/lib/history';
import { useHistory } from '@/lib/useHistory';

/** Ended orders (customer) or jobs (rider), newest first. Used by the Orders and Jobs tabs and /history. */
export function HistoryList({ role }: { role: HistoryRole }) {
  const history = useHistory(role);

  // Coming back from an order (after rating it, say): show the new state.
  const reload = history.reload;
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  function open(id: string) {
    if (role === 'rider') router.push({ pathname: '/job/[id]', params: { id } });
    else router.push({ pathname: '/order/[id]', params: { id } });
  }

  return (
    <>
      {!history.loaded ? (
        <>
          <SkeletonCard />
          <SkeletonCard />
        </>
      ) : history.items.length === 0 && !history.error ? (
        <EmptyState icon={History} message={emptyHistoryMessage(role)} />
      ) : (
        history.items.map((item) => <HistoryRow key={item.id} item={item} role={role} onOpen={open} />)
      )}
      {history.error ? <Text style={styles.error}>{history.error}</Text> : null}
      {history.error && history.items.length === 0 ? (
        <Button title="Try again" variant="secondary" onPress={history.reload} />
      ) : null}
      {history.hasMore ? (
        <Button title="Load more" variant="secondary" onPress={history.loadMore} loading={history.loadingMore} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: 14, color: colors.danger },
});
