'use server';

import { confirmed, NOT_CONFIRMED, run, text } from '@/lib/actions';
import { parseNairaToKobo } from '@/lib/money';
import type { ActionResult } from '@/lib/types';

/** datetime-local in Lagos time ("2026-12-01T14:05") to an ISO timestamp. */
function lagosTime(v: string): string | null {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? `${v}:00+01:00` : null;
}

export async function recordPayment(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const amount = parseNairaToKobo(text(form, 'amount'));
  const paidAt = lagosTime(text(form, 'paidAt'));
  if (!amount) return { error: 'Enter the amount in naira, for example 8,400.' };
  if (!paidAt) return { error: 'Enter when the transfer was made.' };
  return run(
    async (s) =>
      confirmed(form)
        ? s.rpc('dash_record_commission_payment', {
            p_reference_code: text(form, 'referenceCode'),
            p_amount_kobo: amount,
            p_bank_reference: text(form, 'bankReference'),
            p_paid_at: paidAt,
            p_note: text(form, 'note'),
          })
        : NOT_CONFIRMED,
    'Payment recorded.',
    ['/commission', '/'],
  );
}

export async function reverseEntry(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) => (confirmed(form) ? s.rpc('dash_reverse_commission_entry', { p_entry_id: text(form, 'entryId'), p_reason: text(form, 'reason') }) : NOT_CONFIRMED),
    'Entry reversed.',
    ['/commission'],
  );
}
