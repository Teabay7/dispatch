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
