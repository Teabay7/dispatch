// Badge colours for the database's status words. Pure (unit tested with node:test).
// The badge always shows the word itself too: colour is never the only signal.

export type StatusTone = 'success' | 'info' | 'warn' | 'danger' | 'neutral';

const TONES: Record<string, StatusTone> = {
  // Done, approved, healthy
  approved: 'success',
  verified: 'success',
  active: 'success',
  delivered: 'success',
  completed: 'success',
  paid: 'success',
  match: 'success',
  // In progress or waiting on someone
  pending: 'info',
  open: 'info',
  created: 'info',
  rider_requested: 'info',
  accepted: 'info',
  picked_up: 'info',
  awaiting_payment: 'info',
  // Needs an admin's eye
  due: 'warn',
  no_rider_found: 'warn',
  partial: 'warn',
  // Stopped or refused
  rejected: 'danger',
  revoked: 'danger',
  suspended: 'danger',
  cancelled_by_customer: 'danger',
  cancelled_by_rider: 'danger',
  payment_failed: 'danger',
  failed: 'danger',
  mismatch: 'danger',
};

/** The badge tone for a status word; anything unknown (or empty) is neutral. */
export function statusTone(value: string | null | undefined): StatusTone {
  if (!value) return 'neutral';
  return TONES[value] ?? 'neutral';
}
