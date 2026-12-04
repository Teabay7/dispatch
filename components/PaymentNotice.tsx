import { Banner } from '@/components/ui/Banner';

/** SPEC 10.4: the customer pays the rider directly; Dispatch takes no payment in the app. */
export function PaymentNotice() {
  return (
    <Banner
      tone="warn"
      title="You pay the rider directly"
      message="When the rider arrives at the drop-off, pay them by bank transfer into the account shown in the app. They hand over the package once they see your payment. Dispatch does not take any payment in the app. Never pay before the rider arrives."
    />
  );
}
