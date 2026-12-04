import { statusTone } from '@/lib/status';

/** A status word in a pill coloured by its meaning (lib/status.ts). */
export function Badge({ value }: { value: string | null | undefined }) {
  const tone = statusTone(value);
  return <span className={tone === 'neutral' ? 'badge' : `badge ${tone}`}>{value ?? '—'}</span>;
}
