import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { Logo } from '@/components/Logo';
import { SESSION_COOKIE } from '@/lib/guard';
import { serverEnv } from '@/lib/env';
import { readSession, sessionState } from '@/lib/security';
import { getSupabase } from '@/lib/supabaseServer';

import { hasPendingPhone, signOut } from './actions';
import { CodeForm, MfaEnrol, MfaVerify, PhoneForm } from './forms';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const { reason } = await searchParams;
  const supabase = await getSupabase();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  const notice = reason === 'expired' ? <p className="muted">Your session ended. Sign in again.</p> : null;

  if (!user) {
    return (
      <main className="login">
        <div className="login-brand">
          <Logo size={28} />
          <span className="brand-tag">Admin</span>
        </div>
        {notice}
        {(await hasPendingPhone()) ? <CodeForm /> : <PhoneForm />}
        {serverEnv().bootstrap ? <p className="error">Bootstrap mode (local only): the sign-in throttle is off.</p> : null}
      </main>
    );
  }

  const { data: roles } = await supabase.from('user_roles').select('role, status').eq('user_id', user.id);
  const isAdmin = (roles ?? []).some((r) => r.role === 'admin' && r.status === 'active');
  if (!isAdmin) {
    return (
      <main className="login">
        <div className="login-brand">
          <Logo size={28} />
          <span className="brand-tag">Admin</span>
        </div>
        <div className="card">
          <h1>Not an admin</h1>
          <p>This account is not a Dispatch admin.</p>
          <form action={signOut}>
            <button>Sign out</button>
          </form>
        </div>
      </main>
    );
  }

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const session = await readSession((await cookies()).get(SESSION_COOKIE)?.value, serverEnv().sessionSecret);
  if (aal?.currentLevel === 'aal2' && session && sessionState(session, Date.now()) === 'ok') redirect('/');

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const verified = factors?.totp?.[0];
  return (
    <main className="login">
      <div className="login-brand">
        <Logo size={28} />
        <span className="brand-tag">Admin</span>
      </div>
      {notice}
      {verified ? <MfaVerify factorId={verified.id} /> : <MfaEnrol />}
      <form action={signOut}>
        <button className="secondary">Sign out</button>
      </form>
    </main>
  );
}
