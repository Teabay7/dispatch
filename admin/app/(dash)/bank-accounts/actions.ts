'use server';

import { confirmed, NOT_CONFIRMED, run, text } from '@/lib/actions';
import type { ActionResult } from '@/lib/types';

/** Logged in the audit log. The number goes only to this admin's screen. */
export async function revealAccount(accountId: string): Promise<ActionResult> {
  return run(async (s) => {
    const { data, error } = await s.rpc('dash_reveal_bank_account', { p_account_id: accountId });
    return { error, value: data ?? undefined };
  }, 'Shown (logged).');
}

export async function approveAccount(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) =>
      confirmed(form)
        ? s.rpc('dash_approve_bank_account', {
            p_account_id: text(form, 'accountId'),
            p_verified_name: text(form, 'verifiedName'),
            p_note: text(form, 'note') || undefined,
          } as never)
        : NOT_CONFIRMED,
    'Approved.',
    ['/bank-accounts', '/'],
  );
}

export async function rejectAccount(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) => (confirmed(form) ? s.rpc('dash_reject_bank_account', { p_account_id: text(form, 'accountId'), p_reason: text(form, 'reason') }) : NOT_CONFIRMED),
    'Rejected.',
    ['/bank-accounts', '/'],
  );
}

export async function revokeAccount(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) => (confirmed(form) ? s.rpc('dash_revoke_bank_account', { p_account_id: text(form, 'accountId'), p_reason: text(form, 'reason') }) : NOT_CONFIRMED),
    'Revoked.',
    ['/bank-accounts'],
  );
}
