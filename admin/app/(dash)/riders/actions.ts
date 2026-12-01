'use server';

import { confirmed, NOT_CONFIRMED, run, text } from '@/lib/actions';
import type { ActionResult } from '@/lib/types';

export async function reviewKyc(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const decision = text(form, 'decision');
  return run(
    async (s) => (confirmed(form) ? s.rpc('dash_review_kyc', { p_rider_id: text(form, 'riderId'), p_decision: decision, p_reason: text(form, 'reason') }) : NOT_CONFIRMED),
    decision === 'approved' ? 'Approved.' : 'Rejected.',
    ['/riders', '/'],
  );
}

/** Logged: opens a 2-minute grant, then 60-second links. The links are never logged. */
export async function openPhotos(riderId: string): Promise<ActionResult> {
  return run(async (s) => {
    const { data, error } = await s.rpc('dash_open_kyc_photos', { p_rider_id: riderId });
    if (error || !data?.[0]) return { error: error ?? { message: 'Rider not found' } };
    const paths = [data[0].id_photo_path, data[0].selfie_path].filter((p): p is string => !!p);
    const signed = await s.storage.from('rider-kyc').createSignedUrls(paths, 60);
    if (signed.error) return { error: { message: 'Rider not found' } };
    return { error: null, urls: signed.data.map((d) => d.signedUrl).filter((u): u is string => !!u) };
  }, 'Photos opened (this view is logged).');
}

export async function setRoleStatus(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const to = text(form, 'to') === 'suspended' ? 'suspended' : 'active';
  return run(
    async (s) =>
      confirmed(form)
        ? s
            .from('user_roles')
            .update({ status: to, suspended_reason: to === 'suspended' ? text(form, 'reason') || 'Suspended by an admin' : null })
            .eq('user_id', text(form, 'userId'))
            .eq('role', text(form, 'role') as 'customer' | 'rider')
        : NOT_CONFIRMED,
    to === 'suspended' ? 'Suspended.' : 'Reactivated.',
    ['/riders'],
  );
}
