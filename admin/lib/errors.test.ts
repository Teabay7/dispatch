/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enrolErrorMessage, friendlyError } from './errors.ts';

test('known database messages pass through; internal details never do', () => {
  assert.equal(friendlyError('You cannot act on your own order'), 'You cannot act on your own order.');
  assert.equal(friendlyError('new row for relation "app_settings" violates check constraint "app_settings_rating_window_range"'),
    'That value is outside the allowed range.');
  assert.match(friendlyError('duplicate key value violates unique constraint "x" DETAIL: Key (phone)=(2348031234567)'), /did not work/);
  assert.match(friendlyError(undefined), /did not work/);
});

test('authenticator set-up refusals say what to change, without internal details', () => {
  assert.match(enrolErrorMessage('mfa_totp_enroll_not_enabled'), /TOTP \(App Authenticator\)" to Enabled/);
  assert.match(enrolErrorMessage('too_many_enrolled_mfa_factors'), /unfinished authenticator set-ups/);
  assert.match(enrolErrorMessage('something_else', 422), /^Could not start the set-up \(code: something_else, status: 422\)\. /);
  assert.match(enrolErrorMessage(undefined, 500), /no email address, an admin must add one first \(admin guide §2\.3\)/);
  assert.match(enrolErrorMessage(undefined), /code: none, status: none/);
  // Anything that isn't a plain code is not shown.
  assert.match(enrolErrorMessage('Bad <b>stuff</b> 0803 123 4567', 400), /code: none, status: 400/);
});
