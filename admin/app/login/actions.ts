'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { SESSION_COOKIE } from '@/lib/guard';
import { serverEnv } from '@/lib/env';
import { enrolErrorMessage } from '@/lib/errors';
import {
  COOKIE_OPTIONS,
  hashIp,
  isAllowedOrigin,
  normalizeAdminPhone,
  remainingSigninDelay,
  signSession,
  signValue,
  SIGNIN_CODE_FAILED_MESSAGE,
  SIGNIN_REQUESTED_MESSAGE,
  verifyValue,
} from '@/lib/security';
import { getSupabase } from '@/lib/supabaseServer';

const PENDING_COOKIE = 'dash_pending';
const PENDING_MS = 10 * 60_000;

export type LoginState = { message?: string; error?: string };
export type EnrolState = { factorId?: string; qr?: string; secret?: string; error?: string };

async function assertOrigin() {
  const h = await headers();
  if (!isAllowedOrigin(h.get('origin'), serverEnv().origin)) throw new Error('Request refused');
}

async function padFrom(startedMs: number) {
  const wait = remainingSigninDelay(startedMs, Date.now());
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

async function ipHash(): Promise<string> {
  const h = await headers();
  const ip =
    h.get('x-nf-client-connection-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip') ?? 'unknown';
  return hashIp(ip, serverEnv().sessionSecret);
}

async function gate(phone: string, kind: 'request' | 'verify'): Promise<boolean> {
  const env = serverEnv();
  if (env.bootstrap) return true;
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc('dash_signin_gate', {
    p_gate_key: env.gateKey,
    p_phone: phone,
    p_ip_hash: await ipHash(),
    p_kind: kind,
  });
  return !error && data === true;
}

async function pendingPhone(): Promise<string | null> {
  const store = await cookies();
  const payload = await verifyValue(store.get(PENDING_COOKIE)?.value, serverEnv().sessionSecret);
  if (!payload) return null;
  const [phone, expires] = payload.split('.');
  return Number(expires) > Date.now() ? phone : null;
}

/** Step 1: a phone number. Same message and at least 1.5 s, whatever happens. */
export async function requestCode(_prev: LoginState, form: FormData): Promise<LoginState> {
  const started = Date.now();
  await assertOrigin();
  const phone = normalizeAdminPhone(String(form.get('phone') ?? ''));
  if (phone) {
    try {
      if (await gate(phone, 'request')) {
        const supabase = await getSupabase();
        await supabase.auth.signInWithOtp({ phone: `+${phone}`, options: { shouldCreateUser: false } });
      }
    } catch {
      // Same answer either way.
    }
    const store = await cookies();
    store.set(PENDING_COOKIE, await signValue(`${phone}.${Date.now() + PENDING_MS}`, serverEnv().sessionSecret), {
      ...COOKIE_OPTIONS,
      maxAge: PENDING_MS / 1000,
    });
  }
  await padFrom(started);
  return phone ? { message: SIGNIN_REQUESTED_MESSAGE } : { error: 'Enter a Nigerian mobile number.' };
}

/** Step 2: the SMS code. */
export async function verifyCode(_prev: LoginState, form: FormData): Promise<LoginState> {
  const started = Date.now();
  await assertOrigin();
  const phone = await pendingPhone();
  const code = String(form.get('code') ?? '').trim();
  let ok = false;
  if (phone && /^\d{6}$/.test(code) && (await gate(phone, 'verify'))) {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.verifyOtp({ phone: `+${phone}`, token: code, type: 'sms' });
    ok = !error;
    if (!ok && !serverEnv().bootstrap) {
      await supabase.rpc('dash_signin_failed', { p_gate_key: serverEnv().gateKey, p_phone: phone, p_ip_hash: await ipHash() });
    }
  }
  await padFrom(started);
  if (!ok) return { error: SIGNIN_CODE_FAILED_MESSAGE };
  (await cookies()).delete(PENDING_COOKIE);
  redirect('/login');
}

export async function startOver() {
  await assertOrigin();
  (await cookies()).delete(PENDING_COOKIE);
  redirect('/login');
}

async function ownAdminRole(): Promise<boolean> {
  const supabase = await getSupabase();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return false;
  // The person's own roles: readable before the authenticator step, no new migration needed.
  const { data } = await supabase.from('user_roles').select('role, status').eq('user_id', user.user.id);
  return (data ?? []).some((r) => r.role === 'admin' && r.status === 'active');
}

/** Step 3a: set up the authenticator (first sign-in). */
export async function startEnrol(): Promise<EnrolState> {
  await assertOrigin();
  if (!(await ownAdminRole())) return { error: 'This account is not a Dispatch admin.' };
  const supabase = await getSupabase();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  if ((factors?.totp ?? []).length > 0) return { error: 'An authenticator is already set up. Enter its code instead.' };
  for (const f of factors?.all ?? []) {
    if (f.factor_type === 'totp' && f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Dispatch admin' });
  if (error || !data) return { error: enrolErrorMessage(error?.code, error?.status) };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** Step 3b: the 6-digit code from the authenticator app. Starts the dashboard session. */
export async function verifyAuthenticator(_prev: LoginState, form: FormData): Promise<LoginState> {
  await assertOrigin();
  if (!(await ownAdminRole())) return { error: 'This account is not a Dispatch admin.' };
  const factorId = String(form.get('factorId') ?? '');
  const code = String(form.get('code') ?? '').trim();
  const supabase = await getSupabase();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  if (!(factors?.all ?? []).some((f) => f.id === factorId) || !/^\d{6}$/.test(code)) {
    return { error: 'That code did not work. Check the time on your phone and try again.' };
  }
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: 'That code did not work. Check the time on your phone and try again.' };
  const now = Date.now();
  (await cookies()).set(SESSION_COOKIE, await signSession({ startedAt: now, lastSeen: now }, serverEnv().sessionSecret), {
    ...COOKIE_OPTIONS,
    maxAge: 12 * 60 * 60,
  });
  redirect('/');
}

/** Sign out here, or everywhere (all of this admin's sessions). */
export async function signOut(form: FormData) {
  await assertOrigin();
  const supabase = await getSupabase();
  await supabase.auth.signOut({ scope: form.get('scope') === 'global' ? 'global' : 'local' });
  const store = await cookies();
  for (const c of store.getAll()) {
    if (c.name === SESSION_COOKIE || c.name === PENDING_COOKIE || c.name.startsWith('sb-')) store.delete(c.name);
  }
  redirect('/login');
}

export async function hasPendingPhone(): Promise<boolean> {
  return (await pendingPhone()) !== null;
}
