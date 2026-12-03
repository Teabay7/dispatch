// Pure helpers for going online and sending the rider's location.
// No Expo imports here, so they can be unit-tested with node --test.

/** Options for the foreground location watch (battery-friendly, idle rider). */
export const LOCATION_WATCH = {
  /** Android: minimum time between position updates. */
  timeIntervalMs: 30_000,
  /** Only report a new position after moving this far. */
  distanceIntervalM: 50,
} as const;

/** When a new position is worth sending to the server. */
export const SEND_RULES = {
  /** Never send more often than this. */
  minIntervalMs: 30_000,
  /** Send after moving at least this far (and minIntervalMs has passed). */
  minDistanceM: 50,
  /** Send at least this often, even when not moving, so the rider does not look stale. */
  heartbeatMs: 120_000,
  /** Do not re-send a position older than this (no fresh fix = let the rider go stale). */
  maxFixAgeMs: 240_000,
} as const;

export type SendRules = typeof SEND_RULES;

export type Fix = { lat: number; lng: number; accuracyM: number | null; at: number };
export type Sent = { lat: number; lng: number; at: number };

const EARTH_RADIUS_M = 6_371_000;

/** Great-circle distance in metres (haversine). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Should this new position be sent, given the last one the server accepted? */
export function shouldSendLocation(last: Sent | null, next: Fix, rules: SendRules = SEND_RULES): boolean {
  if (!last) return true;
  const elapsed = next.at - last.at;
  if (elapsed >= rules.heartbeatMs) return true;
  if (elapsed < rules.minIntervalMs) return false;
  return distanceMeters(last, next) >= rules.minDistanceM;
}

/**
 * Should the heartbeat re-send the latest position now? Only when a heartbeat is due
 * and the position is recent: without a fresh fix (GPS lost, location turned off)
 * we stop sending, so the server sets the rider offline after the stale window.
 */
export function shouldSendHeartbeat(
  last: Sent | null,
  latestFix: Fix | null,
  now: number,
  rules: SendRules = SEND_RULES,
): boolean {
  if (!latestFix) return false;
  if (now - latestFix.at > rules.maxFixAgeMs) return false;
  if (!last) return true;
  return now - last.at >= rules.heartbeatMs;
}

// ---------------------------------------------------------------------------
// Permission and location-services state
// ---------------------------------------------------------------------------

export type PermissionInput = {
  status: 'granted' | 'denied' | 'undetermined';
  canAskAgain: boolean;
  /** Android 12+: 'coarse' when the user picked "Approximate". */
  androidAccuracy?: 'fine' | 'coarse' | 'none' | null;
};

export type LocationAccess =
  | 'ready'
  | 'needs_permission' // never asked
  | 'denied' // refused, can ask again
  | 'blocked' // refused with "Don't ask again": only Settings can fix it
  | 'approximate_only' // granted, but only approximate location
  | 'services_off'; // device location is turned off

export function mapLocationAccess(permission: PermissionInput, servicesEnabled: boolean): LocationAccess {
  if (permission.status === 'undetermined') return 'needs_permission';
  if (permission.status === 'denied') return permission.canAskAgain ? 'denied' : 'blocked';
  if (permission.androidAccuracy === 'coarse') return 'approximate_only';
  if (!servicesEnabled) return 'services_off';
  return 'ready';
}

/** Should we show the system permission prompt (again)? */
export function shouldRequestPermission(permission: PermissionInput): boolean {
  if (permission.status === 'undetermined') return true;
  if (permission.status === 'denied') return permission.canAskAgain;
  // "Approximate" can be upgraded to precise from the prompt on Android 12+.
  return permission.androidAccuracy === 'coarse' && permission.canAskAgain;
}

export type AccessAction = 'retry' | 'open_settings' | 'enable_services';

export function locationAccessMessage(
  access: Exclude<LocationAccess, 'ready'>,
): { message: string; action: AccessAction; actionLabel: string } {
  switch (access) {
    case 'needs_permission':
    case 'denied':
      return {
        message: 'Dispatch needs your location to put you online. Choose "While using the app" and "Precise".',
        action: 'retry',
        actionLabel: 'Allow location',
      };
    case 'blocked':
      return {
        message:
          'Location permission is turned off for Dispatch. Open Settings, tap Permissions → Location, and choose "Allow only while using the app" with "Use precise location" on.',
        action: 'open_settings',
        actionLabel: 'Open settings',
      };
    case 'approximate_only':
      return {
        message:
          'Dispatch needs your precise location to send you nearby deliveries. Approximate location can be kilometres off. Turn on "Use precise location" in Settings.',
        action: 'open_settings',
        actionLabel: 'Open settings',
      };
    case 'services_off':
      return {
        message: 'Your phone\'s location is turned off. Turn it on to go online.',
        action: 'enable_services',
        actionLabel: 'Turn on location',
      };
  }
}

// ---------------------------------------------------------------------------
// Server errors
// ---------------------------------------------------------------------------

/** The server refused: offline, suspended, not approved, or not this rider. Stop sending. */
export function isAccessRefused(error: { code?: string | null; message?: string | null }): boolean {
  return error.code === '42501' || /row-level security/i.test(error.message ?? '');
}

export function friendlyOnlineError(error: { code?: string | null; message?: string | null }): string {
  const message = error.message ?? '';
  if (/KYC approved with an active rider role to go online/i.test(message)) {
    return 'You cannot go online: your rider verification is not approved or your rider account is suspended.';
  }
  if (/commission is due/i.test(message)) {
    return 'You cannot go online until your Dispatch commission is paid. The amount and reference are on your home screen.';
  }
  if (/verified bank account is required to go online/i.test(message)) {
    return 'You cannot go online until your bank account is approved.';
  }
  if (isAccessRefused(error)) {
    return 'You are offline. Your phone stopped sharing its location, or your rider account changed. Go online again if you can.';
  }
  return 'We could not reach Dispatch. Check your connection and try again.';
}

// ---------------------------------------------------------------------------
// Background sharing (feature 9): a location foreground service started from the
// rider's own "Go online" tap. No "Allow all the time" permission is used.
// ---------------------------------------------------------------------------

/** What the location service asks Android for. Sending still follows SEND_RULES. */
export const BACKGROUND_UPDATES = {
  /** One position about every minute, also when standing still (keeps the heartbeat alive). */
  timeIntervalMs: 60_000,
  /** 0: no distance filter, or a still rider would get no updates with the screen off. */
  distanceIntervalM: 0,
} as const;

/** The notification Android shows the whole time the service runs. */
export const SERVICE_NOTIFICATION = {
  title: "Dispatch: you're online",
  body: 'Sharing your location for delivery requests. Open Dispatch and go offline to stop.',
  color: '#263682', // the adire token (constants/theme), inlined so this file stays free of app imports
} as const;

export type TrackingMode = 'background' | 'foreground';

/**
 * Background (the location service) on Android builds that include it; otherwise
 * today's foreground-only sharing, with the "Keep Dispatch open" notice.
 */
export function trackingMode(input: { platform: string; serviceAvailable: boolean }): TrackingMode {
  return input.platform === 'android' && input.serviceAvailable ? 'background' : 'foreground';
}

// --- Disclosure (shown before the permission prompt) -------------------------

/** Change this when the wording changes, so riders see it again. */
export const DISCLOSURE_VERSION = '2026-12-01';

export const LOCATION_DISCLOSURE = {
  title: "Share your location while you're online",
  paragraphs: [
    "While you are online, Dispatch collects your phone's precise location, about once a minute, including when the app is closed or not in use and when your screen is off.",
    'We use it to offer you nearby deliveries, and to show your customer where you are after you accept their order.',
    'Sharing stops as soon as you go offline or sign out. We keep only your latest position, never a history.',
    'A notification stays on your phone the whole time sharing is on.',
  ],
  accept: 'Continue',
  decline: 'Not now',
} as const;

export function needsDisclosure(acceptedVersion: string | null): boolean {
  return acceptedVersion !== DISCLOSURE_VERSION;
}

// --- Background sending: session and errors -----------------------------------

/** Refresh the sign-in when it expires within this margin (timers may not run in the background). */
export const SESSION_REFRESH_MARGIN_MS = 120_000;

export function sessionNeedsRefresh(expiresAtSec: number | null | undefined, nowMs: number): boolean {
  if (!expiresAtSec) return true;
  return expiresAtSec * 1000 - nowMs <= SESSION_REFRESH_MARGIN_MS;
}

/** 'retry': keep sharing and try with the next position. 'stop_*': stop the service. */
export type BackgroundVerdict = 'retry' | 'stop_refused' | 'stop_no_session';

type ErrorLike = { code?: string | null; message?: string | null; status?: number | null; name?: string | null };

/** A failed refresh or a missing sign-in. Network trouble is not a reason to stop. */
export function classifySessionError(error: ErrorLike): BackgroundVerdict {
  if (error.name === 'AuthRetryableFetchError' || error.status === 0 || error.status == null) return 'retry';
  if (error.status >= 500) return 'retry';
  return 'stop_no_session'; // 400/401/403: refresh token gone, used or revoked
}

/** A failed location upload. Only the server's refusal stops sharing. */
export function classifySendError(error: ErrorLike): BackgroundVerdict {
  return isAccessRefused(error) ? 'stop_refused' : 'retry';
}

/** The newest of a batch of positions (Android may deliver several at once). */
export function newestLocation<T extends { timestamp: number }>(locations: readonly T[]): T | null {
  let newest: T | null = null;
  for (const l of locations) if (!newest || l.timestamp > newest.timestamp) newest = l;
  return newest;
}

// --- Logging: fixed codes only (never coordinates, tokens, addresses or numbers) ---

export const BG_LOG_CODES = [
  'task_error',
  'retry_session',
  'retry_send',
  'stop_refused',
  'stop_no_session',
  'stop_error',
  'start_failed',
] as const;
export type BgLogCode = (typeof BG_LOG_CODES)[number];

export function bgLog(code: BgLogCode): string {
  return `dispatch-bg: ${code}`;
}

// --- Battery -------------------------------------------------------------------

export type BatteryAdvice = { show: boolean; message: string; tips: string[] };

const BRAND_TIPS: { match: RegExp; tips: string[] }[] = [
  {
    match: /tecno|infinix|itel|transsion/i,
    tips: [
      'Phone Master → App management (or Auto-start): allow Dispatch.',
      'Settings → Battery → App launch → Dispatch → Manage manually: turn on all three switches.',
    ],
  },
  { match: /xiaomi|redmi|poco/i, tips: ['Settings → Apps → Dispatch → Battery saver → No restrictions, and turn on Autostart.'] },
  { match: /samsung/i, tips: ['Settings → Battery → Background usage limits → Never sleeping apps → add Dispatch.'] },
  { match: /huawei|honor/i, tips: ['Settings → Battery → App launch → Dispatch → Manage manually: turn on all three switches.'] },
  { match: /oppo|realme|oneplus|vivo/i, tips: ['Settings → Battery → Dispatch → Allow background activity.'] },
];

export function batteryAdvice(input: {
  platform: string;
  optimisationOn: boolean | null;
  lowPowerOn: boolean | null;
  manufacturer: string | null;
}): BatteryAdvice {
  if (input.platform !== 'android' || (!input.optimisationOn && !input.lowPowerOn)) {
    return { show: false, message: '', tips: [] };
  }
  const message = input.optimisationOn
    ? 'Your phone may stop Dispatch to save battery, and you would miss deliveries. Set Dispatch to "Unrestricted" (or "Don\'t optimise").'
    : 'Battery saver is on. It can delay your location, and you may be set offline. Turn it off while you work if you can.';
  const brand = BRAND_TIPS.find((b) => input.manufacturer && b.match.test(input.manufacturer));
  const tips = brand ? brand.tips : ['Settings → Apps → Dispatch → Battery → Unrestricted.'];
  return { show: true, message, tips };
}

// --- Who may be online ------------------------------------------------------------

/**
 * Whether this rider may be online, as far as the app knows.
 * - 'allowed': everything has loaded and nothing blocks them.
 * - 'not_allowed': something that has loaded rules them out.
 * - 'unknown': still loading (cold start) or a load failed. The app must not stop a
 *   running location service on 'unknown'; the server stays the source of truth.
 */
export type OnlineGate = 'unknown' | 'allowed' | 'not_allowed';

export type OnlineGateInput = {
  /** The rider role's status, or null when the user has no rider role. */
  riderRoleStatus: string | null;
  kyc: { loaded: boolean; approved: boolean };
  bank: { loaded: boolean; verified: boolean };
  commission: { loaded: boolean; due: boolean };
};

export function onlineGate(input: OnlineGateInput): OnlineGate {
  const { riderRoleStatus, kyc, bank, commission } = input;
  if (riderRoleStatus !== 'active') return 'not_allowed';
  // Any blocker that has loaded is enough, even while the rest is still loading.
  if (kyc.loaded && !kyc.approved) return 'not_allowed';
  if (bank.loaded && !bank.verified) return 'not_allowed';
  if (commission.loaded && commission.due) return 'not_allowed';
  if (!kyc.loaded || !bank.loaded || !commission.loaded) return 'unknown';
  return 'allowed';
}
