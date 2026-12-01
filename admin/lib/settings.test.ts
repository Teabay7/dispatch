/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRange, rangesByColumn, settingValueError } from './settings.ts';

test('ranges are read from the real check definitions', () => {
  assert.deepEqual(parseRange('CHECK (((rating_window_days >= 1) AND (rating_window_days <= 30)))'),
    { column: 'rating_window_days', min: 1, max: 30 });
  assert.deepEqual(parseRange('CHECK ((base_fee_kobo >= 0))'), { column: 'base_fee_kobo', min: 0, max: null });
  assert.equal(parseRange('CHECK ((id = 1))'), null);
  const map = rangesByColumn([
    'CHECK (((push_hourly_cap_per_user >= 10) AND (push_hourly_cap_per_user <= 500)))',
    'CHECK ((id = 1))',
  ]);
  assert.deepEqual(Object.keys(map), ['push_hourly_cap_per_user']);
});

test('values are checked against their range before sending', () => {
  const r = { column: 'x', min: 1, max: 30 };
  assert.equal(settingValueError('7', r, 'integer'), null);
  assert.equal(settingValueError('0', r, 'integer'), 'At least 1');
  assert.equal(settingValueError('31', r, 'integer'), 'At most 30');
  assert.equal(settingValueError('7.5', r, 'integer'), 'Enter a whole number');
  assert.equal(settingValueError('true', undefined, 'boolean'), null);
  assert.equal(settingValueError('yes', undefined, 'boolean'), 'Choose on or off');
});
