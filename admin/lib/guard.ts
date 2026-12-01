// Who may see a page or run an action: a signed-in admin with the authenticator step,
// within the session limits. The database checks again on every call.
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { serverEnv } from './env.ts';
import { isAllowedOrigin, readSession, sessionState } from './security.ts';
import { getSupabase } from './supabaseServer.ts';

export const SESSION_COOKIE = 'dash_session';

export type Admin = { id: string; name: string };

export async function requireAdmin() {
  const env = serverEnv();
  const store = await cookies();
  const session = await readSession(store.get(SESSION_COOKIE)?.value, env.sessionSecret);
  if (!session || sessionState(session, Date.now()) !== 'ok') redirect('/login?reason=expired');

  const supabase = await getSupabase();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect('/login');
  const { data } = await supabase.rpc('dash_whoami');
  const me = data?.[0];
  if (!me?.admin_role_active || !me.authenticator_done) redirect('/login');
  return { supabase, admin: { id: me.admin_id, name: me.display_name } satisfies Admin };
}

/** Every server action starts here: same-origin request, then the admin check. */
export async function guardAction() {
  const env = serverEnv();
  const h = await headers();
  if (!isAllowedOrigin(h.get('origin'), env.origin)) {
    throw new Error('Request refused');
  }
  return requireAdmin();
}

export type ActionResult = { ok?: string; error?: string; value?: string };
