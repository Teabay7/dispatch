'use server';

import { confirmed, NOT_CONFIRMED, run, text } from '@/lib/actions';
import type { ActionResult } from '@/lib/types';

export async function saveSetting(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const key = text(form, 'key');
  const raw = text(form, 'value');
  const value = raw === 'true' ? true : raw === 'false' ? false : /^-?\d+$/.test(raw) ? Number(raw) : null;
  if (value === null) return { error: 'Enter a whole number, or on/off.' };
  return run(
    async (s) => (confirmed(form) ? s.rpc('dash_update_settings', { p_changes: { [key]: value } }) : NOT_CONFIRMED),
    'Saved.',
    ['/settings'],
  );
}

export async function saveServiceArea(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const lat = Number(text(form, 'lat'));
  const lng = Number(text(form, 'lng'));
  const radius = Number(text(form, 'radius'));
  if (![lat, lng].every(Number.isFinite) || !Number.isInteger(radius)) return { error: 'Enter a valid centre and radius.' };
  return run(
    async (s) =>
      confirmed(form)
        ? s.rpc('dash_save_service_area', {
            p_id: text(form, 'id') || (null as unknown as string),
            p_name: text(form, 'name'),
            p_center_lat: lat,
            p_center_lng: lng,
            p_radius_m: radius,
            p_active: form.get('active') === 'on',
          })
        : NOT_CONFIRMED,
    'Saved.',
    ['/settings'],
  );
}

export async function saveCompanyAccount(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const number = text(form, 'accountNumber');
  if (!/^\d{10}$/.test(number)) return { error: 'The account number has 10 digits.' };
  return run(
    async (s) =>
      confirmed(form)
        ? s.rpc('dash_set_company_payment_account', { p_bank_name: text(form, 'bankName'), p_account_number: number, p_account_name: text(form, 'accountName') })
        : NOT_CONFIRMED,
    'Company account changed.',
    ['/settings'],
  );
}
