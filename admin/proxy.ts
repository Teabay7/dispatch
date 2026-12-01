// Runs before every dashboard page: keeps the Supabase sign-in fresh and enforces the
// session limits (30 minutes idle, 12 hours at most). The pages and actions check the
// admin again; this is the first gate, not the only one.
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

import { COOKIE_OPTIONS, readSession, sessionState, signSession } from './lib/security.ts';

const SESSION_COOKIE = 'dash_session';

function signOutResponse(request: NextRequest) {
  const url = new URL('/login', request.url);
  url.searchParams.set('reason', 'expired');
  const res = NextResponse.redirect(url);
  for (const c of request.cookies.getAll()) {
    if (c.name === SESSION_COOKIE || c.name.startsWith('sb-')) res.cookies.delete(c.name);
  }
  return res;
}

export async function proxy(request: NextRequest) {
  const secret = process.env.DASHBOARD_SESSION_SECRET ?? '';
  let response = NextResponse.next({ request });

  // Refresh the Supabase tokens in httpOnly cookies.
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
    cookieOptions: COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, { ...options, ...COOKIE_OPTIONS });
      },
    },
  });
  await supabase.auth.getUser();

  if (request.nextUrl.pathname.startsWith('/login')) return response;

  const session = secret.length >= 32 ? await readSession(request.cookies.get(SESSION_COOKIE)?.value, secret) : null;
  if (!session || sessionState(session, Date.now()) !== 'ok') return signOutResponse(request);

  response.cookies.set(SESSION_COOKIE, await signSession({ startedAt: session.startedAt, lastSeen: Date.now() }, secret), {
    ...COOKIE_OPTIONS,
    maxAge: 12 * 60 * 60,
  });
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
