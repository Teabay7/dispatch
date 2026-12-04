/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { statusTone } from './status.ts';

test('finished and approved states are success', () => {
  for (const s of ['approved', 'verified', 'active', 'delivered', 'completed', 'paid', 'match']) {
    assert.equal(statusTone(s), 'success', s);
  }
});

test('waiting and in-progress states are info', () => {
  for (const s of ['pending', 'open', 'created', 'rider_requested', 'accepted', 'picked_up', 'awaiting_payment']) {
    assert.equal(statusTone(s), 'info', s);
  }
});

test('states that need an admin are warn', () => {
  for (const s of ['due', 'no_rider_found', 'partial']) assert.equal(statusTone(s), 'warn', s);
});

test('stopped and refused states are danger', () => {
  for (const s of [
    'rejected',
    'revoked',
    'suspended',
    'cancelled_by_customer',
    'cancelled_by_rider',
    'payment_failed',
    'failed',
    'mismatch',
  ]) {
    assert.equal(statusTone(s), 'danger', s);
  }
});

test('unknown, neutral or missing values are neutral', () => {
  for (const s of ['unpaid', 'withdrawn', 'replaced', 'something_new', '', null, undefined]) {
    assert.equal(statusTone(s), 'neutral', String(s));
  }
});
