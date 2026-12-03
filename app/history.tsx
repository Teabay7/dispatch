import { Stack, useLocalSearchParams } from 'expo-router';

import { HistoryList } from '@/components/HistoryList';
import { Screen } from '@/components/Screen';
import { historyTitle, parseHistoryRole } from '@/lib/history';

/** "Your orders" (customer) or "Your jobs" (rider). The Orders and Jobs tabs show the same list. */
export default function HistoryScreen() {
  const params = useLocalSearchParams<{ role?: string }>();
  const role = parseHistoryRole(params.role);

  return (
    <Screen>
      <Stack.Screen options={{ title: historyTitle(role) }} />
      <HistoryList role={role} />
    </Screen>
  );
}
