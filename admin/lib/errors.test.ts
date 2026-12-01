/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { friendlyError } from './errors.ts';

test('known database messages pass through; internal details never do', () => {
  assert.equal(friendlyError('You cannot act on your own order'), 'You cannot act on your own order.');
  assert.equal(friendlyError('new row for relation "app_settings" violates check constraint "app_settings_rating_window_range"'),
    'That value is outside the allowed range.');
  assert.match(friendlyError('duplicate key value violates unique constraint "x" DETAIL: Key (phone)=(2348031234567)'), /did not work/);
  assert.match(friendlyError(undefined), /did not work/);
});
