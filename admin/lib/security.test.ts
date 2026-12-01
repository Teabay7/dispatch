/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bootstrapEnabled,
  COOKIE_OPTIONS,
  hashIp,
  IDLE_MS,
  isAllowedOrigin,
  MAX_SESSION_MS,
  MIN_SIGNIN_MS,
  normalizeAdminPhone,
  readSession,
  remainingSigninDelay,
  sessionState,
  SIGNIN_CODE_FAILED_MESSAGE,
  SIGNIN_REQUESTED_MESSAGE,
  signSession,
  signValue,
  verifyValue,
} from './security.ts';

const SECRET = 'test-secret-'.repeat(4);
const T0 = 1_800_000_000_000;

test('sessions: 30 minutes idle and 12 hours at most', () => {
  assert.equal(IDLE_MS, 30 * 60_000);
  assert.equal(MAX_SESSION_MS, 12 * 3_600_000);
  assert.equal(sessionState({ startedAt: T0, lastSeen: T0 }, T0 + 29 * 60_000), 'ok');
  assert.equal(sessionState({ startedAt: T0, lastSeen: T0 }, T0 + 30 * 60_000), 'idle');
  assert.equal(sessionState({ startedAt: T0, lastSeen: T0 + 11.9 * 3_600_000 }, T0 + 12 * 3_600_000), 'expired');
  // A cookie claiming to be seen in the future is not trusted.
  assert.equal(sessionState({ startedAt: T0, lastSeen: T0 + 3_600_000 }, T0), 'expired');
});

test('the session cookie is signed; any change or another secret is refused', async () => {
  const value = await signSession({ startedAt: T0, lastSeen: T0 + 5 }, SECRET);
  assert.deepEqual(await readSession(value, SECRET), { startedAt: T0, lastSeen: T0 + 5 });
  assert.equal(await readSession(value.replace(String(T0), String(T0 + 1)), SECRET), null);
  assert.equal(await readSession(value, 'another-secret-'.repeat(3)), null);
  assert.equal(await readSession(undefined, SECRET), null);
  assert.equal(await readSession('garbage', SECRET), null);
  assert.equal(await verifyValue(`${await signValue('a.b', SECRET)}x`, SECRET), null);
});

test('cookies are httpOnly, secure and SameSite=Strict', () => {
  assert.deepEqual(COOKIE_OPTIONS, { httpOnly: true, secure: true, sameSite: 'strict', path: '/' });
});

test('server actions need the exact dashboard origin; a missing Origin is refused', () => {
  const allowed = 'https://admin.example.ng';
  assert.equal(isAllowedOrigin('https://admin.example.ng', allowed), true);
  assert.equal(isAllowedOrigin(null, allowed), false);
  assert.equal(isAllowedOrigin(undefined, allowed), false);
  assert.equal(isAllowedOrigin('', allowed), false);
  assert.equal(isAllowedOrigin('http://admin.example.ng', allowed), false);
  assert.equal(isAllowedOrigin('https://admin.example.ng:8443', allowed), false);
  assert.equal(isAllowedOrigin('https://evil.example.ng', allowed), false);
  assert.equal(isAllowedOrigin('https://admin.example.ng.evil.com', allowed), false);
  assert.equal(isAllowedOrigin('https://admin.example.ng/path', allowed), false);
  assert.equal(isAllowedOrigin('null', allowed), false);
  assert.equal(isAllowedOrigin('https://admin.example.ng', ''), false);
});

test('bootstrap mode only in local development, never in a production build', () => {
  assert.equal(bootstrapEnabled({ NODE_ENV: 'development', DASHBOARD_BOOTSTRAP: '1' }), true);
  assert.equal(bootstrapEnabled({ NODE_ENV: 'production', DASHBOARD_BOOTSTRAP: '1' }), false);
  assert.equal(bootstrapEnabled({ NODE_ENV: 'test', DASHBOARD_BOOTSTRAP: '1' }), false);
  assert.equal(bootstrapEnabled({ NODE_ENV: 'development', DASHBOARD_BOOTSTRAP: 'true' }), false);
  assert.equal(bootstrapEnabled({ NODE_ENV: 'development' }), false);
});

test('the sign-in step takes at least 1.5 s whether or not a code is sent', () => {
  assert.equal(MIN_SIGNIN_MS, 1500);
  assert.equal(remainingSigninDelay(T0, T0 + 200), 1300);
  assert.equal(remainingSigninDelay(T0, T0 + 1500), 0);
  assert.equal(remainingSigninDelay(T0, T0 + 4000), 0);
});

test('sign-in messages never say whether a number is an admin', () => {
  assert.match(SIGNIN_REQUESTED_MESSAGE, /^If this number belongs/);
  for (const m of [SIGNIN_REQUESTED_MESSAGE, SIGNIN_CODE_FAILED_MESSAGE]) assert.doesNotMatch(m, /not an admin|no account|unknown/i);
});

test('phone numbers are normalised like the app stores them', () => {
  assert.equal(normalizeAdminPhone('0803 123 4567'), '2348031234567');
  assert.equal(normalizeAdminPhone('+234 803 123 4567'), '2348031234567');
  assert.equal(normalizeAdminPhone('2348000000190'), '2348000000190');
  assert.equal(normalizeAdminPhone('12345'), null);
  assert.equal(normalizeAdminPhone('+1 415 555 0100'), null);
});

test('the IP hash is a keyed 64-character hex string, never the address', async () => {
  const h = await hashIp('203.0.113.7', SECRET);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(h, /203/);
  assert.notEqual(h, await hashIp('203.0.113.7', 'other-secret-'.repeat(3)));
  assert.equal(h, await hashIp('203.0.113.7', SECRET));
});
