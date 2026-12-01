// Display helpers. Times are shown in Lagos time (WAT) wherever the admin is.

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** Only the last 4 digits of a phone number. */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return '—';
  return `••••${phone.slice(-4)}`;
}

/** A short reference for an order id when it has no payment reference. */
export function shortId(id: string): string {
  return id.slice(0, 8);
}
