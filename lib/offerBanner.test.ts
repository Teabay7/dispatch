/// <reference types="node" />
// Run: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shouldShowOfferBanner, type OfferBannerState } from './offerBanner.ts';

const base: OfferBannerState = { signedIn: true, hasOffer: true, secondsLeft: 30, mode: 'customer', pathname: '/' };

test('shows on Customer Home while an offer is live', () => {
  assert.equal(shouldShowOfferBanner(base), true);
});

test('shows on any other screen, in either mode', () => {
  for (const pathname of ['/orders', '/account', '/order/abc', '/history', '/jobs', '/money']) {
    assert.equal(shouldShowOfferBanner({ ...base, pathname }), true, `customer ${pathname}`);
    assert.equal(shouldShowOfferBanner({ ...base, mode: 'rider', pathname }), true, `rider ${pathname}`);
  }
});

test('hidden on Rider Home, where the offer card already is', () => {
  assert.equal(shouldShowOfferBanner({ ...base, mode: 'rider', pathname: '/' }), false);
});

test('hidden with no offer, or once its time is up', () => {
  assert.equal(shouldShowOfferBanner({ ...base, hasOffer: false }), false);
  assert.equal(shouldShowOfferBanner({ ...base, secondsLeft: 0 }), false);
  assert.equal(shouldShowOfferBanner({ ...base, secondsLeft: -1 }), false);
});

test('hidden when not signed in and onboarded (sign-in, verify, onboarding)', () => {
  for (const pathname of ['/sign-in', '/verify', '/onboarding']) {
    assert.equal(shouldShowOfferBanner({ ...base, signedIn: false, pathname }), false, pathname);
  }
});
