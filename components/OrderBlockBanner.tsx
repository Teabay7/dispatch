import { Button } from '@/components/Button';
import { Banner } from '@/components/ui/Banner';
import { orderBlockMessage, type OrderBlockReason } from '@/lib/delivery';

type OrderBlockBannerProps = {
  reason: OrderBlockReason;
  onOpen: () => void;
};

/** Shown while the customer can't place new orders (the database enforces it). */
export function OrderBlockBanner({ reason, onOpen }: OrderBlockBannerProps) {
  return (
    <Banner tone="danger" title="You can't place new orders yet" message={orderBlockMessage(reason)}>
      <Button title="Open that order" variant="secondary" onPress={onOpen} />
    </Banner>
  );
}
