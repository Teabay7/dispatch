import { Package, Plus } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListRow } from '@/components/ui/ListRow';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusPill } from '@/components/ui/StatusPill';
import { Text } from '@/components/ui/Text';
import { colors } from '@/constants/theme';
import { formatNaira } from '@/lib/commission';
import { orderStatusPill } from '@/lib/orders';
import type { OrderSummary } from '@/lib/useOrders';

type ActiveOrdersCardProps = {
  orders: OrderSummary[];
  error: string | null;
  onNewOrder: () => void;
  onOpenOrder: (id: string) => void;
  /** The customer has an unsettled order: no new orders until it is settled. */
  blocked?: boolean;
};

/** Customer Home: "Send a package", then the orders still in progress. */
export function ActiveOrdersCard({ orders, error, onNewOrder, onOpenOrder, blocked = false }: ActiveOrdersCardProps) {
  const sendButton = <Button title="Send a package" icon={Plus} onPress={onNewOrder} disabled={blocked} />;

  if (orders.length === 0 && !error) {
    return (
      <Card>
        <EmptyState icon={Package} message="No deliveries in progress. Send a package anywhere in Ede." />
        {sendButton}
      </Card>
    );
  }

  return (
    <>
      {sendButton}
      <SectionHeader title="In progress" />
      <Card>
        {orders.map((o, i) => {
          const pill = orderStatusPill(o.status);
          return (
            <ListRow
              key={o.id}
              title={`To ${o.dropoff_address}`}
              subtitle={formatNaira(o.price_kobo)}
              trailing={<StatusPill tone={pill.tone} label={pill.label} />}
              onPress={() => onOpenOrder(o.id)}
              divider={i < orders.length - 1}
            />
          );
        })}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  error: { fontSize: 14, lineHeight: 20, color: colors.danger },
});
