// Security rules for the dashboard that don't need Next.js (unit tested with node:test).

/** Idle timeout and maximum session length (agreed: 30 minutes, 12 hours). */
export const IDLE_MS = 30 * 60_000;
export const MAX_SESSION_MS = 12 * 60 * 60_000;

/** The sign-in step always takes at least this long, so timing can't reveal admins. */
export const MIN_SIGNIN_MS = 1500;

export function remainingSigninDelay(startedMs: number, nowMs: number, minMs = MIN_SIGNIN_MS): number {
  return Math.max(0, startedMs + minMs - nowMs);
}

/** Shown whatever happened, so the page never reveals which numbers are admins. */
export const SIGNIN_REQUESTED_MESSAGE = 'If this number belongs to a Dispatch admin, we have sent a code by SMS.';
export const SIGNIN_CODE_FAILED_MESSAGE = 'That code did not work, or it has expired. Request a new one.';

/**
 * Server actions must come from the dashboard's own address. Next.js lets a request
 * with no Origin header through; we don't. Exact match on scheme, host and port.
 */
export function isAllowedOrigin(origin: string | null | undefined, allowedOrigin: string): boolean {
  if (!origin || !allowedOrigin) return false;
  try {
    return new URL(origin).origin === new URL(allowedOrigin).origin && origin === new URL(origin).origin;
  } catch {
    return false;
  }
}

/** Every cookie the dashboard sets: not readable by page scripts, HTTPS only, same site only. */
export const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' } as const;

/**
 * Bootstrap mode (first admin, before the migration is on hosted) skips the sign-in
 * throttle. Only `next dev` on a Mac: a production build always ignores it.
 */
export function bootstrapEnabled(env: { NODE_ENV?: string; DASHBOARD_BOOTSTRAP?: string }): boolean {
  return env.NODE_ENV === 'development' && env.DASHBOARD_BOOTSTRAP === '1';
}

// --- Session cookie: "<startedAt>.<lastSeen>.<signature>" ------------------------------

export type SessionTimes = { startedAt: number; lastSeen: number };
export type SessionState = 'ok' | 'idle' | 'expired';

export function sessionState(s: SessionTimes, nowMs: number): SessionState {
  if (nowMs - s.startedAt >= MAX_SESSION_MS || s.lastSeen > nowMs + 60_000) return 'expired';
  if (nowMs - s.lastSeen >= IDLE_MS) return 'idle';
  return 'ok';
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

function toB64Url(bytes: ArrayBuffer): string {
  return Buffer.from(bytes).toString('base64url');
}

export async function signValue(payload: string, secret: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(payload));
  return `${payload}.${toB64Url(sig)}`;
}

/** Returns the payload if the signature is right (constant-time check), else null. */
export async function verifyValue(value: string | undefined, secret: string): Promise<string | null> {
  if (!value) return null;
  const dot = value.lastIndexOf('.');
  if (dot <= 0) return null;
  const payload = value.slice(0, dot);
  let sig: Buffer;
  try {
    sig = Buffer.from(value.slice(dot + 1), 'base64url');
  } catch {
    return null;
  }
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), Uint8Array.from(sig), new TextEncoder().encode(payload));
  return ok ? payload : null;
}

export async function signSession(s: SessionTimes, secret: string): Promise<string> {
  return signValue(`${s.startedAt}.${s.lastSeen}`, secret);
}

export async function readSession(value: string | undefined, secret: string): Promise<SessionTimes | null> {
  const payload = await verifyValue(value, secret);
  if (!payload) return null;
  const [a, b] = payload.split('.');
  const startedAt = Number(a);
  const lastSeen = Number(b);
  if (!Number.isSafeInteger(startedAt) || !Number.isSafeInteger(lastSeen) || lastSeen < startedAt) return null;
  return { startedAt, lastSeen };
}

/** A keyed hash of the client's address for the sign-in throttle (the database never sees the IP). */
export async function hashIp(ip: string, secret: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(`ip:${secret}`), new TextEncoder().encode(ip));
  return Buffer.from(sig).toString('hex');
}

/** Nigerian mobile number as stored in profiles.phone ("2348031234567"), or null. */
export function normalizeAdminPhone(input: string): string | null {
  const digits = input.replace(/[\s().-]/g, '').replace(/^\+/, '');
  const local = /^0([789][01]\d{8})$/.exec(digits);
  if (local) return `234${local[1]}`;
  if (/^234[789][01]\d{8}$/.test(digits)) return digits;
  return null;
}
