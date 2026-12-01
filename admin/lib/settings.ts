// Settings ranges, read from the table's own checks (the database stays the source of truth).

export type Range = { column: string; min: number; max: number | null };

/** "CHECK (((x >= 1) AND (x <= 30)))" or "CHECK ((x >= 0))" -> a range; anything else -> null. */
export function parseRange(definition: string): Range | null {
  const between = /^CHECK \(\(\((\w+) >= (-?\d+)\) AND \(\1 <= (-?\d+)\)\)\)$/.exec(definition.trim());
  if (between) return { column: between[1], min: Number(between[2]), max: Number(between[3]) };
  const atLeast = /^CHECK \(\((\w+) >= (-?\d+)\)\)$/.exec(definition.trim());
  if (atLeast) return { column: atLeast[1], min: Number(atLeast[2]), max: null };
  return null;
}

export function rangesByColumn(definitions: string[]): Record<string, Range> {
  const out: Record<string, Range> = {};
  for (const d of definitions) {
    const r = parseRange(d);
    if (r) out[r.column] = r;
  }
  return out;
}

/** Plain words for the settings page; the database column name is shown too. */
export const SETTING_LABELS: Record<string, string> = {
  base_fee_kobo: 'Base fee (kobo)',
  per_km_rate_kobo: 'Price per km (kobo)',
  commission_bps: 'Commission (basis points, 1500 = 15%)',
  commission_trips_per_cycle: 'Trips per commission cycle',
  rider_stale_after_minutes: 'Rider offline after no location (minutes)',
  offer_timeout_seconds: 'Offer timeout (seconds)',
  dispatch_search_minutes: 'Search for a rider for (minutes)',
  dispatch_max_radius_m: 'Search radius (metres)',
  dispute_window_days: 'Dispute window (days)',
  rating_window_days: 'Rating window (days)',
  push_enabled: 'Push notifications on',
  push_hourly_cap_per_user: 'Push notifications per user per hour',
};

/** Checks a typed value against its range before sending (the database checks again). */
export function settingValueError(raw: string, range: Range | undefined, kind: 'integer' | 'boolean'): string | null {
  if (kind === 'boolean') return raw === 'true' || raw === 'false' ? null : 'Choose on or off';
  if (!/^-?\d+$/.test(raw.trim())) return 'Enter a whole number';
  const n = Number(raw);
  if (range && n < range.min) return `At least ${range.min}`;
  if (range && range.max !== null && n > range.max) return `At most ${range.max}`;
  return null;
}
