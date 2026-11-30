// Push notification helpers that don't touch React Native (unit tested with node:test).
// The server decides what to send and writes the text; the app only registers the
// phone, asks for permission at the right moment and opens the right screen on tap.

export type PushRole = 'customer' | 'rider';

export const ANDROID_CHANNEL_ID = 'deliveries';

/** Where a tapped notification should take the user. */
export type PushRoute =
  | { pathname: '/order/[id]'; params: { id: string } }
  | { pathname: '/job/[id]'; params: { id: string } }
  | { pathname: '/' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reads the notification's data (kind, role, order_id) and picks a screen. Unknown or
 * malformed data goes home. A new offer goes home, where the offer card is shown.
 */
export function routeForNotification(data: unknown): PushRoute {
  if (!data || typeof data !== 'object') return { pathname: '/' };
  const d = data as { kind?: unknown; role?: unknown; order_id?: unknown };
  const orderId = typeof d.order_id === 'string' && UUID.test(d.order_id) ? d.order_id : null;
  if (d.kind === 'new_offer' || d.kind === 'commission_due' || !orderId) return { pathname: '/' };
  if (d.role === 'customer') return { pathname: '/order/[id]', params: { id: orderId } };
  if (d.role === 'rider') return { pathname: '/job/[id]', params: { id: orderId } };
  return { pathname: '/' };
}

export type PermissionState = 'granted' | 'denied' | 'undetermined';

/**
 * Ask only when the phone has not been asked yet and the user has not said "Not now"
 * for this role before. A phone that refused is left alone (they can change it in the
 * phone's settings).
 */
export function shouldAskForPush(permission: PermissionState, declinedBefore: boolean): boolean {
  return permission === 'undetermined' && !declinedBefore;
}

/** The one-line explanation shown before the phone's own permission prompt. */
export function pushPromptText(role: PushRole): { title: string; body: string } {
  return role === 'rider'
    ? {
        title: 'Get delivery requests?',
        body: 'We notify you about new requests while you are online, and about your jobs. Requests only reach you for a few minutes after you leave the app.',
      }
    : {
        title: 'Get delivery updates?',
        body: 'We tell you when a rider accepts, picks up, arrives and delivers, so you do not have to keep the app open.',
      };
}

/** Storage key that remembers "Not now" for a role on this phone. */
export function declinedKey(role: PushRole): string {
  return `dispatch.push.declined.${role}`;
}

/** Expo push tokens look like ExponentPushToken[...]; the server checks the same. */
export function isExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/.test(token);
}

/** The platform names the server accepts, or null for anything else (web, simulators). */
export function pushPlatform(os: string): 'android' | 'ios' | null {
  return os === 'android' || os === 'ios' ? os : null;
}
