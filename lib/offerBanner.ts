// No Expo imports here, so it can be unit-tested with node --test.
import type { AppMode } from './modeChoice.ts';

/** The Home tab's path; in Rider mode it already shows the full offer card. */
export const HOME_PATH = '/';

export type OfferBannerState = {
  /** Signed in and onboarded (the banner never shows on sign-in or onboarding). */
  signedIn: boolean;
  hasOffer: boolean;
  secondsLeft: number;
  mode: AppMode;
  /** The current route, from usePathname(). */
  pathname: string;
};

/**
 * Show the offer banner on every screen except Rider Home, where the offer card
 * already is. Nothing shows once the offer's time is up.
 */
export function shouldShowOfferBanner(s: OfferBannerState): boolean {
  if (!s.signedIn || !s.hasOffer || s.secondsLeft <= 0) return false;
  return !(s.mode === 'rider' && s.pathname === HOME_PATH);
}
