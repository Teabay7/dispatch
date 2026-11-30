/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  emptyHistoryMessage,
  formatDateTime,
  friendlyRatingError,
  hasMorePages,
  HISTORY_PAGE_SIZE,
  HISTORY_STATUSES,
  historyRowView,
  historyTitle,
  parseHistoryRole,
  ratingCommentError,
  ratingSummaryText,
  stars,
} from './history.ts';
import { HOME_ORDER_STATUSES, type OrderStatus } from './orders.ts';

test('history lists ended orders only; home keeps active and no-rider-found ones', () => {
  const all: OrderStatus[] = ['created', 'rider_requested', 'accepted', 'picked_up', 'delivered', 'completed',
    'cancelled_by_customer', 'cancelled_by_rider', 'no_rider_found', 'payment_failed'];
  for (const s of all) {
    // Every status shows in exactly one place.
    assert.notEqual(HISTORY_STATUSES.includes(s), HOME_ORDER_STATUSES.includes(s), s);
  }
});

test('history role comes from the route, customer by default', () => {
  assert.equal(parseHistoryRole('rider'), 'rider');
  assert.equal(parseHistoryRole('customer'), 'customer');
  assert.equal(parseHistoryRole(undefined), 'customer');
  assert.equal(parseHistoryRole(['rider']), 'customer');
  assert.equal(historyTitle('rider'), 'Your jobs');
  assert.equal(historyTitle('customer'), 'Your orders');
  assert.match(emptyHistoryMessage('rider'), /Jobs/);
});

test('history rows are worded for the reader', () => {
  assert.deepEqual(historyRowView('customer', 'delivered', 'paid'), { label: 'Delivered', tone: 'done' });
  assert.equal(historyRowView('customer', 'delivered', 'failed').tone, 'stopped');
  assert.equal(historyRowView('customer', 'payment_failed', 'failed').label, 'Not delivered: unpaid');
  assert.equal(historyRowView('rider', 'payment_failed', 'failed').label, 'Marked unpaid');
  assert.equal(historyRowView('customer', 'cancelled_by_customer', 'unpaid').label, 'You cancelled');
  assert.equal(historyRowView('rider', 'cancelled_by_customer', 'unpaid').label, 'Customer cancelled');
  assert.equal(historyRowView('rider', 'cancelled_by_rider', 'unpaid').label, 'You cancelled');
  assert.equal(historyRowView('customer', 'cancelled_by_rider', 'unpaid').label, 'Cancelled');
});

test('dates show day, month, year and time', () => {
  assert.equal(formatDateTime(new Date(2026, 10, 30, 14, 5).toISOString()), '30 Nov 2026, 14:05');
  assert.equal(formatDateTime(new Date(2026, 0, 2, 9, 0).toISOString()), '2 Jan 2026, 09:00');
});

test('load more only after a full page', () => {
  assert.equal(hasMorePages(HISTORY_PAGE_SIZE), true);
  assert.equal(hasMorePages(HISTORY_PAGE_SIZE - 1), false);
  assert.equal(hasMorePages(0), false);
});

test('stars', () => {
  assert.equal(stars(4), '★★★★☆');
  assert.equal(stars(5), '★★★★★');
  assert.equal(stars(1), '★☆☆☆☆');
  assert.equal(stars(4.3), '★★★★☆');
});

test('rating comments match the server rules', () => {
  assert.equal(ratingCommentError(''), null);
  assert.equal(ratingCommentError('Fast and polite, ring 2 times'), null);
  assert.equal(ratingCommentError('a'.repeat(200)), null);
  assert.equal(ratingCommentError('a'.repeat(201)), 'Keep the comment shorter');
  // Extra spaces are tidied by the server, so they don't count.
  assert.equal(ratingCommentError(`${'a'.repeat(100)}     ${'a'.repeat(99)}`), null);
  assert.match(ratingCommentError('call 0803 123 4567') ?? '', /phone or account numbers/);
  assert.match(ratingCommentError('acct 012.345.6789') ?? '', /phone or account numbers/);
});

test('the rider sees an average only from 3 ratings', () => {
  assert.match(ratingSummaryText(null, 0), /No ratings yet/);
  assert.equal(ratingSummaryText(null, 1), '1 rating so far. Your average shows after 3.');
  assert.equal(ratingSummaryText(null, 2), '2 ratings so far. Your average shows after 3.');
  assert.equal(ratingSummaryText(4.3, 3), '4.3 out of 5, from 3 ratings');
  assert.equal(ratingSummaryText(5, 12), '5.0 out of 5, from 12 ratings');
});

test('friendlyRatingError: known messages pass through, unknown text is never shown', () => {
  assert.equal(friendlyRatingError('You have already rated this delivery'), 'You have already rated this delivery.');
  assert.equal(
    friendlyRatingError('You can rate a rider only after a successful delivery, for a few days'),
    'You can rate a rider only after a successful delivery, for a few days.',
  );
  assert.match(friendlyRatingError('duplicate key value violates unique constraint "ratings_one_per_order"'), /Something went wrong/);
  assert.match(friendlyRatingError(undefined), /Something went wrong/);
});
