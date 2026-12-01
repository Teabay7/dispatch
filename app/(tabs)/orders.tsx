import { HistoryList } from '@/components/HistoryList';
import { Screen } from '@/components/Screen';

/** Customer tab: past orders. */
export default function OrdersTab() {
  return (
    <Screen>
      <HistoryList role="customer" />
    </Screen>
  );
}
