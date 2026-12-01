/// <reference types="node" />
// Background sharing (feature 9): intervals and thresholds, permission states, the
// disclosure, session refresh and error handling, battery advice, safe logging, and
// a source check that the location service starts only from the rider's own tap.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  BACKGROUND_UPDATES,
  batteryAdvice,
  BG_LOG_CODES,
  bgLog,
  classifySendError,
  classifySessionError,
  DISCLOSURE_VERSION,
  LOCATION_DISCLOSURE,
  mapLocationAccess,
  needsDisclosure,
  newestLocation,
  SEND_RULES,
  SERVICE_NOTIFICATION,
  sessionNeedsRefresh,
  shouldRequestPermission,
  shouldSendLocation,
  trackingMode,
} from './riderOnline.ts';

const EDE = { lat: 7.7333, lng: 4.4333 };
const T0 = 1_800_000_000_000;
const ROOT = new URL('..', import.meta.url).pathname;

// --- Intervals and thresholds ------------------------------------------------------

test('the service asks for a position every minute with no distance filter', () => {
  assert.equal(BACKGROUND_UPDATES.timeIntervalMs, 60_000);
  assert.equal(BACKGROUND_UPDATES.distanceIntervalM, 0);
  // A heartbeat must fit at least twice in the 5-minute stale window, with the
  // service delivering a position every minute.
  assert.ok(SEND_RULES.heartbeatMs + BACKGROUND_UPDATES.timeIntervalMs <= 5 * 60_000 / 2 + 60_000);
  assert.ok(SEND_RULES.minIntervalMs <= BACKGROUND_UPDATES.timeIntervalMs);
});

test('a still rider with the screen off: one send per heartbeat, not one per position', () => {
  let last = null as { lat: number; lng: number; at: number } | null;
  let sends = 0;
  // Ten minutes of positions, one a minute, standing still.
  for (let minute = 0; minute <= 10; minute++) {
    const fix = { ...EDE, accuracyM: 30, at: T0 + minute * 60_000 };
    if (shouldSendLocation(last, fix)) {
      sends++;
      last = { lat: fix.lat, lng: fix.lng, at: fix.at };
    }
  }
  assert.equal(sends, 6); // minutes 0, 2, 4, 6, 8, 10
});

test('a moving rider: sent every minute once they have moved 50 m', () => {
  const last = { ...EDE, at: T0 };
  assert.equal(shouldSendLocation(last, { lat: EDE.lat + 0.0009, lng: EDE.lng, accuracyM: 20, at: T0 + 60_000 }), true);
  assert.equal(shouldSendLocation(last, { lat: EDE.lat + 0.0002, lng: EDE.lng, accuracyM: 20, at: T0 + 60_000 }), false);
});

test('background mode needs Android and a build with the service; otherwise foreground only', () => {
  assert.equal(trackingMode({ platform: 'android', serviceAvailable: true }), 'background');
  assert.equal(trackingMode({ platform: 'android', serviceAvailable: false }), 'foreground');
  assert.equal(trackingMode({ platform: 'ios', serviceAvailable: true }), 'foreground');
  assert.equal(trackingMode({ platform: 'web', serviceAvailable: false }), 'foreground');
});

// --- Permission states ------------------------------------------------------------

test('permission states: only "while using" with precise location is needed', () => {
  // Never asked, refused, refused for good, approximate only, location off, ready.
  assert.equal(mapLocationAccess({ status: 'undetermined', canAskAgain: true }, true), 'needs_permission');
  assert.equal(mapLocationAccess({ status: 'denied', canAskAgain: true }, true), 'denied');
  assert.equal(mapLocationAccess({ status: 'denied', canAskAgain: false }, true), 'blocked');
  assert.equal(mapLocationAccess({ status: 'granted', canAskAgain: true, androidAccuracy: 'coarse' }, true), 'approximate_only');
  assert.equal(mapLocationAccess({ status: 'granted', canAskAgain: true, androidAccuracy: 'fine' }, false), 'services_off');
  // "Only while using the app" is exactly what the service needs: ready.
  assert.equal(mapLocationAccess({ status: 'granted', canAskAgain: true, androidAccuracy: 'fine' }, true), 'ready');
  assert.equal(shouldRequestPermission({ status: 'denied', canAskAgain: false }), false);
});

test('the app never asks for "Allow all the time" (no background location permission in the build)', () => {
  const appJson = readFileSync(join(ROOT, 'app.json'), 'utf8');
  assert.match(appJson, /"isAndroidBackgroundLocationEnabled": false/);
  assert.match(appJson, /"isAndroidForegroundServiceEnabled": true/);
  for (const file of sourceFiles()) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /requestBackgroundPermissionsAsync|ACCESS_BACKGROUND_LOCATION/, file);
  }
});

// --- Disclosure -------------------------------------------------------------------

test('the disclosure shows until this wording has been accepted', () => {
  assert.equal(needsDisclosure(null), true);
  assert.equal(needsDisclosure('2020-01-01'), true);
  assert.equal(needsDisclosure(DISCLOSURE_VERSION), false);
});

test('the disclosure says what, when, why, and that it runs when the app is closed', () => {
  const text = [LOCATION_DISCLOSURE.title, ...LOCATION_DISCLOSURE.paragraphs].join(' ');
  assert.match(text, /precise location/);
  assert.match(text, /including when the app is closed or not in use/);
  assert.match(text, /nearby deliveries/);
  assert.match(text, /stops as soon as you go offline or sign out/);
  assert.match(text, /never a history/);
  assert.match(SERVICE_NOTIFICATION.body, /go offline to stop/);
});

// --- Session refresh and errors -------------------------------------------------------

test('the sign-in is refreshed when it expires within two minutes, or its expiry is unknown', () => {
  const now = T0;
  assert.equal(sessionNeedsRefresh(now / 1000 + 3600, now), false);
  assert.equal(sessionNeedsRefresh(now / 1000 + 119, now), true);
  assert.equal(sessionNeedsRefresh(now / 1000 - 10, now), true);
  assert.equal(sessionNeedsRefresh(undefined, now), true);
});

test('network drops keep sharing; a missing sign-in or a server refusal stops it', () => {
  assert.equal(classifySessionError({ name: 'AuthRetryableFetchError', status: 0 }), 'retry');
  assert.equal(classifySessionError({ status: 503 }), 'retry');
  assert.equal(classifySessionError({ name: 'AuthApiError', status: 400, code: 'refresh_token_not_found' }), 'stop_no_session');
  assert.equal(classifySessionError({ name: 'AuthSessionMissingError', status: 400 }), 'stop_no_session');
  assert.equal(classifySendError({ code: '42501', message: 'new row violates row-level security policy' }), 'stop_refused');
  assert.equal(classifySendError({ message: 'TypeError: Network request failed' }), 'retry');
  assert.equal(classifySendError({ code: 'PGRST301', message: 'JWT expired' }), 'retry');
});

test('the newest position of a batch is used', () => {
  assert.equal(newestLocation([{ timestamp: 3 }, { timestamp: 9 }, { timestamp: 5 }])?.timestamp, 9);
  assert.equal(newestLocation([]), null);
});

// --- Battery --------------------------------------------------------------------

test('battery advice: only on Android when optimisation or battery saver is on, with brand tips', () => {
  assert.equal(batteryAdvice({ platform: 'android', optimisationOn: false, lowPowerOn: false, manufacturer: 'TECNO' }).show, false);
  assert.equal(batteryAdvice({ platform: 'ios', optimisationOn: true, lowPowerOn: true, manufacturer: 'Apple' }).show, false);
  const tecno = batteryAdvice({ platform: 'android', optimisationOn: true, lowPowerOn: false, manufacturer: 'TECNO' });
  assert.equal(tecno.show, true);
  assert.match(tecno.message, /Unrestricted/);
  assert.match(tecno.tips.join(' '), /Phone Master/);
  assert.match(batteryAdvice({ platform: 'android', optimisationOn: true, lowPowerOn: false, manufacturer: 'samsung' }).tips[0], /Never sleeping/);
  assert.match(batteryAdvice({ platform: 'android', optimisationOn: false, lowPowerOn: true, manufacturer: 'Xiaomi' }).message, /Battery saver is on/);
  assert.match(batteryAdvice({ platform: 'android', optimisationOn: true, lowPowerOn: false, manufacturer: null }).tips[0], /Unrestricted/);
});

// --- Logging and where the service can start ---------------------------------------

test('background log lines are fixed codes with no numbers', () => {
  for (const code of BG_LOG_CODES) assert.match(bgLog(code), /^dispatch-bg: [a-z_]+$/);
});

test('the background module never logs anything but those codes', () => {
  const src = readFileSync(join(ROOT, 'lib/backgroundLocation.ts'), 'utf8');
  const consoleCalls = src.match(/console\.\w+\([^)]*\)/g) ?? [];
  assert.deepEqual(consoleCalls, ['console.warn(bgLog(code)'], 'only log(code) writes to the console');
  // No analytics or error-reporting calls in the task.
  assert.doesNotMatch(src, /analytics|Sentry|captureException|track\(/i);
  // Every log(...) call passes a literal code.
  for (const call of src.match(/(?<!function )\blog\(([^)]*)\)/g) ?? []) {
    assert.match(call, /^log\(('[a-z_]+'|code|reason === 'refused' \? 'stop_refused' : 'stop_no_session')\)$/, call);
  }
});

test('the location service starts only from the rider\'s own Go online tap', () => {
  const offenders: string[] = [];
  for (const file of sourceFiles()) {
    const rel = file.slice(ROOT.length);
    const text = readFileSync(file, 'utf8');
    if (/startLocationUpdatesAsync/.test(text) && rel !== 'lib/backgroundLocation.ts') offenders.push(rel);
    if (/startBackgroundSharingFromTap\(/.test(text) && !['lib/backgroundLocation.ts', 'lib/useRiderOnline.ts'].includes(rel)) {
      offenders.push(rel);
    }
  }
  assert.deepEqual(offenders, [], 'only the online hook may start the service');

  const bg = readFileSync(join(ROOT, 'lib/backgroundLocation.ts'), 'utf8');
  assert.equal((bg.match(/startLocationUpdatesAsync\(/g) ?? []).length, 1);
  assert.match(bg, /if \(trigger !== 'go_online_tap'\) throw/);
  assert.match(bg, /if \(AppState\.currentState !== 'active'\) throw/);
  // The task itself never starts the service.
  const task = bg.slice(bg.indexOf('defineTask'), bg.indexOf('// --- Start and stop'));
  assert.doesNotMatch(task, /startBackgroundSharingFromTap|startLocationUpdatesAsync/);

  // In the hook, the one call sits in the tap path, never in restore or AppState handling.
  const hook = readFileSync(join(ROOT, 'lib/useRiderOnline.ts'), 'utf8');
  const calls = hook.match(/startBackgroundSharingFromTap\('go_online_tap'\)/g) ?? [];
  assert.equal(calls.length, 1);
  const at = hook.indexOf("startBackgroundSharingFromTap('go_online_tap')");
  const before = hook.slice(Math.max(0, at - 400), at);
  assert.match(before, /fromTap/, 'the call is guarded by the tap flag');
  // Push handling never touches location.
  for (const rel of ['lib/usePushNotifications.ts', 'lib/pushDevice.ts']) {
    assert.doesNotMatch(readFileSync(join(ROOT, rel), 'utf8'), /startBackgroundSharing|startLocationUpdates/, rel);
  }
});

function sourceFiles(): string[] {
  const out: string[] = [];
  for (const dir of ['app', 'components', 'lib']) walk(join(ROOT, dir), out);
  return out.filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.ts$/.test(f));
}

function walk(dir: string, out: string[]) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
}
