import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';

import { Button } from '@/components/Button';
import { HistoryRow } from '@/components/HistoryRow';
import { Screen } from '@/components/Screen';
import { colors } from '@/constants/theme';
import { emptyHistoryMessage, historyTitle, parseHistoryRole } from '@/lib/history';
import { useHistory } from '@/lib/useHistory';

/** "Your orders" (customer) or "Your jobs" (rider): ended orders, newest first. */
export default function HistoryScreen() {
  const params = useLocalSearchParams<{ role?: string }>();
  const role = parseHistoryRole(params.role);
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
    <Screen>
      <Stack.Screen options={{ title: historyTitle(role) }} />
      {!history.loaded ? (
        <ActivityIndicator color={colors.primary} />
      ) : history.items.length === 0 && !history.error ? (
        <Text style={styles.muted}>{emptyHistoryMessage(role)}</Text>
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  muted: { fontSize: 15, color: colors.muted },
  error: { fontSize: 14, color: colors.danger },
});
