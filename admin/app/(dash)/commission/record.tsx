'use client';

import { LiveConfirmForm } from '@/components/LiveConfirmForm';
import { confirmCommissionPayment } from '@/lib/confirm';
import { parseNairaToKobo } from '@/lib/money';

import { recordPayment } from './actions';

export function RecordPayment({ riderName, referenceCode, owedKobo }: { riderName: string; referenceCode: string; owedKobo: number }) {
  return (
    <LiveConfirmForm
      action={recordPayment}
      submitLabel="Record payment"
      build={(v) => {
        const amountKobo = parseNairaToKobo(v.amount ?? '');
        if (!amountKobo) return { error: 'Enter the amount in naira, for example 8,400.' };
        return confirmCommissionPayment({ riderName, referenceCode, amountKobo, owedKobo });
      }}
    >
      <input type="hidden" name="referenceCode" value={referenceCode} />
      <label>
        Amount (₦)
        <input name="amount" required inputMode="decimal" placeholder="8,400" />
      </label>
      <label>
        Bank transaction reference
        <input name="bankReference" required maxLength={100} />
      </label>
      <label>
        Transfer time (Lagos)
        <input name="paidAt" type="datetime-local" required />
      </label>
      <label>
        Note
        <input name="note" required maxLength={300} />
      </label>
    </LiveConfirmForm>
  );
}
