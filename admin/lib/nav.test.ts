/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isCurrentPath } from './nav.ts';

test('Overview is current only on the home page', () => {
  assert.equal(isCurrentPath('/', '/'), true);
  assert.equal(isCurrentPath('/riders', '/'), false);
});

test('a section is current on its page and its sub-pages', () => {
  assert.equal(isCurrentPath('/riders', '/riders'), true);
  assert.equal(isCurrentPath('/riders/123', '/riders'), true);
  assert.equal(isCurrentPath('/orders/abc', '/orders'), true);
});

test('a section does not match a different section that shares a prefix', () => {
  assert.equal(isCurrentPath('/riders-archive', '/riders'), false);
  assert.equal(isCurrentPath('/bank-accounts', '/riders'), false);
});
