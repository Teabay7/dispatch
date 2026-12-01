'use server';

import { confirmed, NOT_CONFIRMED, run, text } from '@/lib/actions';
import type { ActionResult } from '@/lib/types';

const paths = (form: FormData) => ['/orders', `/orders/${text(form, 'orderId')}`, '/'];

export async function confirmPayment(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) => (confirmed(form) ? s.rpc('dash_confirm_payment', { p_order_id: text(form, 'orderId'), p_note: text(form, 'note') }) : NOT_CONFIRMED),
    'Payment confirmed.',
    paths(form),
  );
}

export async function completeDelivery(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) => (confirmed(form) ? s.rpc('dash_complete_delivery', { p_order_id: text(form, 'orderId'), p_note: text(form, 'note') }) : NOT_CONFIRMED),
    'Marked delivered.',
    paths(form),
  );
}

export async function markArrived(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) =>
      confirmed(form) ? s.rpc('dash_mark_arrived_at_dropoff', { p_order_id: text(form, 'orderId'), p_note: text(form, 'note') }) : NOT_CONFIRMED,
    'Marked arrived.',
    paths(form),
  );
}

export async function cancelOrder(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) =>
      confirmed(form)
        ? s.rpc('dash_cancel_order', {
            p_order_id: text(form, 'orderId'),
            p_on_behalf_of: text(form, 'onBehalfOf') === 'rider' ? 'rider' : 'customer',
            p_reason: text(form, 'reason'),
          })
        : NOT_CONFIRMED,
    'Cancelled.',
    paths(form),
  );
}

export async function openDispute(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) =>
      s.rpc('dash_open_payment_dispute', {
        p_order_id: text(form, 'orderId'),
        p_raised_as: text(form, 'raisedAs') === 'rider' ? 'rider' : 'customer',
        p_reason: text(form, 'reason'),
        p_details: text(form, 'details'),
      }),
    'Dispute opened.',
    [...paths(form), '/disputes'],
  );
}
