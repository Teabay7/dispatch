'use server';

import { confirmed, NOT_CONFIRMED, run, text } from '@/lib/actions';
import type { ActionResult } from '@/lib/types';

export async function resolveDispute(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) =>
      confirmed(form)
        ? s.rpc('dash_resolve_payment_dispute', {
            p_dispute_id: text(form, 'disputeId'),
            p_outcome: text(form, 'outcome') === 'paid' ? 'paid' : 'not_paid',
            p_found_false: form.get('foundFalse') === 'on',
            p_note: text(form, 'note'),
          })
        : NOT_CONFIRMED,
    'Resolved.',
    ['/disputes', '/'],
  );
}
