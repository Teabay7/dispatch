/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  declinedKey,
  isExpoPushToken,
  pushPlatform,
  pushPromptText,
  routeForNotification,
  shouldAskForPush,
} from './push.ts';

const ORDER = '3f2b8c1e-9a4d-4c6b-8e2f-1a2b3c4d5e6f';

test('a tapped notification opens the order (customer) or the job (rider)', () => {
  assert.deepEqual(routeForNotification({ kind: 'delivered', role: 'customer', order_id: ORDER }), {
    pathname: '/order/[id]',
    params: { id: ORDER },
  });
  assert.deepEqual(routeForNotification({ kind: 'customer_paid', role: 'rider', order_id: ORDER }), {
    pathname: '/job/[id]',
    params: { id: ORDER },
  });
});

test('new offers and commission due open home', () => {
  assert.deepEqual(routeForNotification({ kind: 'new_offer', role: 'rider', order_id: ORDER }), { pathname: '/' });
  assert.deepEqual(routeForNotification({ kind: 'commission_due', role: 'rider', order_id: null }), { pathname: '/' });
});

test('"you\'re offline" and kinds this app version does not know open home', () => {
  assert.deepEqual(routeForNotification({ kind: 'set_offline', role: 'rider', order_id: null }), { pathname: '/' });
  assert.deepEqual(routeForNotification({ kind: 'some_future_kind', role: 'rider', order_id: null }), { pathname: '/' });
});

test('unknown or malformed data opens home, never a made-up route', () => {
  for (const data of [null, undefined, 'x', 42, {}, { role: 'customer' },
    { kind: 'delivered', role: 'customer', order_id: '../admin' },
    { kind: 'delivered', role: 'admin', order_id: ORDER },
    { kind: 'delivered', role: 'customer', order_id: 12345 }]) {
    assert.deepEqual(routeForNotification(data), { pathname: '/' }, JSON.stringify(data));
  }
});

test('the app asks only once, and never after a refusal or "Not now"', () => {
  assert.equal(shouldAskForPush('undetermined', false), true);
  assert.equal(shouldAskForPush('undetermined', true), false);
  assert.equal(shouldAskForPush('granted', false), false);
  assert.equal(shouldAskForPush('denied', false), false);
});

test('the explanation is worded per role and carries no numbers', () => {
  const rider = pushPromptText('rider');
  const customer = pushPromptText('customer');
  assert.match(rider.title, /requests/);
  assert.match(customer.title, /updates/);
  for (const t of [rider, customer]) assert.doesNotMatch(t.title + t.body, /[0-9]/);
  assert.notEqual(declinedKey('rider'), declinedKey('customer'));
});

test('push tokens and platforms match what the server accepts', () => {
  assert.equal(isExpoPushToken('ExponentPushToken[abcdefghij0123]'), true);
  assert.equal(isExpoPushToken('ExpoPushToken[abcdefghij0123]'), true);
  assert.equal(isExpoPushToken('ExponentPushToken[short]'), false);
  assert.equal(isExpoPushToken('fcm-raw-token'), false);
  assert.equal(isExpoPushToken(undefined), false);
  assert.equal(pushPlatform('android'), 'android');
  assert.equal(pushPlatform('ios'), 'ios');
  assert.equal(pushPlatform('web'), null);
});
