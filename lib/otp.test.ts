/// <reference types="node" />
// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanOtp, OTP_LENGTH, otpBoxes } from './otp.ts';

test('the code is 6 digits', () => {
  assert.equal(OTP_LENGTH, 6);
});

test('cleanOtp keeps digits only and stops at 6', () => {
  assert.equal(cleanOtp('123456'), '123456');
  assert.equal(cleanOtp('123 456'), '123456');
  assert.equal(cleanOtp('Your code is 482913.'), '482913');
  assert.equal(cleanOtp('12345678'), '123456');
  assert.equal(cleanOtp('abc'), '');
  assert.equal(cleanOtp(''), '');
});

test('otpBoxes fills boxes left to right and points at the next empty one', () => {
  assert.deepEqual(otpBoxes(''), { digits: ['', '', '', '', '', ''], active: 0 });
  assert.deepEqual(otpBoxes('12'), { digits: ['1', '2', '', '', '', ''], active: 2 });
});

test('otpBoxes keeps the last box active once all six are filled', () => {
  assert.deepEqual(otpBoxes('123456'), { digits: ['1', '2', '3', '4', '5', '6'], active: 5 });
  assert.deepEqual(otpBoxes('1234567'), { digits: ['1', '2', '3', '4', '5', '6'], active: 5 });
});
