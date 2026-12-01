// Money in kobo (integers only). Used for previews; the database does the real work.

export function formatNaira(kobo: number): string {
  const sign = kobo < 0 ? '-' : '';
  const abs = Math.abs(kobo);
  const naira = Math.floor(abs / 100).toLocaleString('en-NG');
  const rest = abs % 100;
  return `${sign}₦${naira}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** "8,400" or "8400.50" in naira to kobo, without floating point. Null if not a positive amount. */
export function parseNairaToKobo(input: string): number | null {
  const s = input.replace(/[₦,\s]/g, '');
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const kobo = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0');
  return kobo > 0 ? kobo : null;
}

export type PaymentPreview = { kind: 'partial' | 'full' | 'overpayment'; balanceAfterKobo: number };

/** What recording this payment does to what the rider owes (positive = still owes). */
export function paymentPreview(owedKobo: number, amountKobo: number): PaymentPreview {
  const after = owedKobo - amountKobo;
  return { kind: after > 0 ? 'partial' : after === 0 ? 'full' : 'overpayment', balanceAfterKobo: after };
}
