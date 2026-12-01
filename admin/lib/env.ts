// Server-only settings. Client components must never import this file (a source check
// enforces it). No value here is ever logged.

type ServerEnv = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  origin: string;
  sessionSecret: string;
  gateKey: string;
  bootstrap: boolean;
};

import { bootstrapEnabled } from './security.ts';

export function serverEnv(): ServerEnv {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  const origin = process.env.DASHBOARD_ORIGIN ?? '';
  const sessionSecret = process.env.DASHBOARD_SESSION_SECRET ?? '';
  const gateKey = process.env.DASHBOARD_GATE_KEY ?? '';
  if (!supabaseUrl || !supabaseAnonKey || !origin || sessionSecret.length < 32 || gateKey.length < 32) {
    // The message names no values.
    throw new Error('Dashboard settings are missing or too short. See admin/.env.example.');
  }
  return {
    supabaseUrl,
    supabaseAnonKey,
    origin,
    sessionSecret,
    gateKey,
    bootstrap: bootstrapEnabled({ NODE_ENV: process.env.NODE_ENV, DASHBOARD_BOOTSTRAP: process.env.DASHBOARD_BOOTSTRAP }),
  };
}
