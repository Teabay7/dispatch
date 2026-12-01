// Database messages that are safe to show as they are. Anything else is replaced, so
// internal details never reach the page.
const SAFE = [
  'Admins only',
  'You cannot review your own verification',
  'You cannot review your own bank account',
  'You cannot act on your own order',
  'You cannot record or reverse your own commission',
  'You cannot resolve a flag about yourself',
  'You cannot change your own roles',
  'Choose approve or reject',
  'Give the rider a reason',
  'Keep the reason short, with no phone or account numbers',
  'This rider is not waiting for a decision',
  'Rider not found',
  'Bank account not found',
  'Dispute not found',
  'Order not found',
  'Unknown setting',
  'Wrong type for a setting',
  'Nothing to change',
  'Give the area a short name',
  'Service area not found',
  'A name mismatch can only be approved with a review note',
  'Only a pending bank account can be approved',
  'A rejection needs a reason the rider can act on',
  'This bank transfer is already recorded',
  'Unknown commission reference code',
  'The amount must be more than zero (in kobo)',
  'Enter the bank transaction reference',
  'Enter a note',
  'This order has already ended',
  'This dispute is not open',
  'The outcome must be paid or not_paid',
  'Do not put phone or account numbers in the reason',
];

export function friendlyError(message: string | null | undefined): string {
  if (message) {
    const known = SAFE.find((m) => message.includes(m));
    if (known) return known.endsWith('.') ? known : `${known}.`;
    if (/violates check constraint "app_settings_/.test(message)) return 'That value is outside the allowed range.';
  }
  return 'That did not work. Check the details and try again.';
}

/** Why Supabase refused to start an authenticator set-up, in words an admin can act on. */
export function enrolErrorMessage(code: string | null | undefined, status?: number | null): string {
  switch (code) {
    case 'mfa_totp_enroll_not_enabled':
      return 'Authenticator set-up is turned off in Supabase. In the Supabase dashboard, open Authentication → Multi-Factor (MFA), set "TOTP (App Authenticator)" to Enabled, save, then try again.';
    case 'too_many_enrolled_mfa_factors':
      return 'This account has too many unfinished authenticator set-ups. Remove them in Supabase (Authentication → Users → this user → MFA factors), then try again.';
    case 'mfa_factor_name_conflict':
      return 'An unfinished set-up already exists. Reload this page and try again.';
    case 'mfa_verified_factor_exists':
      return 'An authenticator is already set up. Reload this page and enter its code.';
    default: {
      // Only a short code and the HTTP status: never Supabase's free-text message.
      const safeCode = code && /^[a-z_]{1,60}$/.test(code) ? code : 'none';
      const safeStatus = typeof status === 'number' && Number.isInteger(status) ? status : 'none';
      return `Could not start the set-up (code: ${safeCode}, status: ${safeStatus}). If this account has no email address, an admin must add one first (admin guide §2.3). Otherwise reload the page and try again.`;
    }
  }
}
