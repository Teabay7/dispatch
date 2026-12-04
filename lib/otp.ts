// No Expo imports here, so it can be unit-tested with node --test.

/** Length of the SMS sign-in code. */
export const OTP_LENGTH = 6;

/** Typed or pasted text cut down to the code's digits ("123 456" → "123456"). */
export function cleanOtp(text: string): string {
  return text.replace(/\D/g, '').slice(0, OTP_LENGTH);
}

/**
 * One entry per box: the digit, or '' when still empty. `active` is the box the
 * next digit goes into (the last box once all are filled).
 */
export function otpBoxes(code: string): { digits: string[]; active: number } {
  const clean = cleanOtp(code);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => clean[i] ?? '');
  return { digits, active: Math.min(clean.length, OTP_LENGTH - 1) };
}
