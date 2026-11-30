// Order history and ratings helpers that don't touch React Native (unit tested with node:test).
// Ratings are written only by the server (rate_order); these helpers only shape what is shown.
import type { PaymentStatus } from './delivery.ts';
import type { OrderStatus } from './orders.ts';

export type HistoryRole = 'customer' | 'rider';

export const HISTORY_PAGE_SIZE = 20;

/**
 * Orders that have ended. No-rider-found orders stay on home (the customer can search
 * again or cancel there), and active ones show as the current order or job.
 */
export const HISTORY_STATUSES: OrderStatus[] = [
  'delivered',
  'completed',
  'cancelled_by_customer',
  'cancelled_by_rider',
  'payment_failed',
];

export function parseHistoryRole(value: string | string[] | undefined): HistoryRole {
  return value === 'rider' ? 'rider' : 'customer';
}

export function historyTitle(role: HistoryRole): string {
  return role === 'rider' ? 'Your jobs' : 'Your orders';
}

export function emptyHistoryMessage(role: HistoryRole): string {
  return role === 'rider' ? 'Jobs you finish will show here.' : 'Deliveries you finish will show here.';
}

export type HistoryRowView = { label: string; tone: 'done' | 'stopped' };

/** The outcome line for one past order, worded for the person reading it. */
export function historyRowView(role: HistoryRole, status: OrderStatus, paymentStatus: PaymentStatus): HistoryRowView {
  if (status === 'delivered' || status === 'completed') {
    return paymentStatus === 'paid'
      ? { label: 'Delivered', tone: 'done' }
      : { label: 'Delivered, payment not settled', tone: 'stopped' };
  }
  if (status === 'payment_failed') {
    return { label: role === 'rider' ? 'Marked unpaid' : 'Not delivered: unpaid', tone: 'stopped' };
  }
  if (status === 'cancelled_by_customer') {
    return { label: role === 'rider' ? 'Customer cancelled' : 'You cancelled', tone: 'stopped' };
  }
  if (status === 'cancelled_by_rider') {
    return { label: role === 'rider' ? 'You cancelled' : 'Cancelled', tone: 'stopped' };
  }
  return { label: 'Ended', tone: 'stopped' };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "30 Nov 2026, 14:05" in the phone's time zone. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

/** A full page came back, so there may be more. */
export function hasMorePages(pageLength: number): boolean {
  return pageLength >= HISTORY_PAGE_SIZE;
}

// --- Ratings ------------------------------------------------------------------

export const STAR_SCORES = [1, 2, 3, 4, 5] as const;

/** "★★★★☆" for 4. */
export function stars(score: number): string {
  const n = Math.max(0, Math.min(5, Math.round(score)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

export const RATING_COMMENT_MAX = 200;

/** Matches the server: at most 200 characters, no phone or account numbers. */
export function ratingCommentError(comment: string): string | null {
  if (comment.trim().replace(/\s+/g, ' ').length > RATING_COMMENT_MAX) return 'Keep the comment shorter';
  if (/[0-9]{7,}/.test(comment.replace(/[\s.-]/g, ''))) return "Don't include phone or account numbers";
  return null;
}

/** The rider's own rating line on home. The average shows only from 3 ratings. */
export function ratingSummaryText(average: number | null, count: number): string {
  if (count === 0) return 'No ratings yet. Customers can rate you after each delivery.';
  if (average === null) {
    return `${count} ${count === 1 ? 'rating' : 'ratings'} so far. Your average shows after 3.`;
  }
  return `${average.toFixed(1)} out of 5, from ${count} ratings`;
}

// Server messages that are safe to show as they are.
const SAFE_RATING_MESSAGES = [
  'Order not found',
  'Your customer account cannot rate riders right now',
  'You have already rated this delivery',
  'You can rate a rider only after a successful delivery, for a few days',
  'Choose from one to five stars',
  'Keep the comment shorter',
  'Do not put phone or account numbers in the comment',
];

export function friendlyRatingError(message: string | null | undefined): string {
  if (message) {
    const known = SAFE_RATING_MESSAGES.find((m) => message.includes(m));
    if (known) return `${known}.`;
  }
  return 'Something went wrong. Check your connection and try again.';
}
