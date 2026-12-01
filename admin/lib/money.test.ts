/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatNaira, parseNairaToKobo, paymentPreview } from './money.ts';

test('naira formatting', () => {
  assert.equal(formatNaira(840000), '₦8,400');
  assert.equal(formatNaira(840050), '₦8,400.50');
  assert.equal(formatNaira(-5000), '-₦50');
});

test('typed naira become integer kobo, without floating point', () => {
  assert.equal(parseNairaToKobo('8,400'), 840000);
  assert.equal(parseNairaToKobo('₦8400.5'), 840050);
  assert.equal(parseNairaToKobo('0.29'), 29);
  assert.equal(parseNairaToKobo('0'), null);
  assert.equal(parseNairaToKobo('-5'), null);
  assert.equal(parseNairaToKobo('8.400'), null);
  assert.equal(parseNairaToKobo('abc'), null);
});

test('payment preview: partial, full, overpayment', () => {
  assert.deepEqual(paymentPreview(840000, 500000), { kind: 'partial', balanceAfterKobo: 340000 });
  assert.deepEqual(paymentPreview(840000, 840000), { kind: 'full', balanceAfterKobo: 0 });
  assert.deepEqual(paymentPreview(840000, 900000), { kind: 'overpayment', balanceAfterKobo: -60000 });
});
