/// <reference types="node" />
// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pickMode } from './modeChoice.ts';

test('keeps the saved mode when the account still holds that role', () => {
  assert.equal(pickMode('rider', ['customer', 'rider']), 'rider');
  assert.equal(pickMode('customer', ['customer', 'rider']), 'customer');
});

test('falls back when the saved role is gone', () => {
  assert.equal(pickMode('rider', ['customer']), 'customer');
  assert.equal(pickMode('customer', ['rider']), 'rider');
});

test('defaults to Customer, then Rider, with nothing saved', () => {
  assert.equal(pickMode(null, ['customer', 'rider']), 'customer');
  assert.equal(pickMode(null, ['rider']), 'rider');
  assert.equal(pickMode(null, []), 'customer');
});
