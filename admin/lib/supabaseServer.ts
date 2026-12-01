// The only Supabase client in the dashboard: server side, acting as the signed-in
// admin through httpOnly cookies. There is no browser client and no service-role key.
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import type { Database } from '../../types/database';
import { serverEnv } from './env.ts';
import { COOKIE_OPTIONS } from './security.ts';

export async function getSupabase() {
  const env = serverEnv();
  const store = await cookies();
  return createServerClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
    cookieOptions: COOKIE_OPTIONS,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, { ...options, ...COOKIE_OPTIONS });
        } catch {
          // Server Components can't set cookies; the proxy refreshes them instead.
        }
      },
    },
  });
}
