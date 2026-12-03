// No Expo imports here, so it can be unit-tested with node --test.

export type AppMode = 'customer' | 'rider';

/** The saved mode if the account still has that role; otherwise Customer first, then Rider. */
export function pickMode(saved: AppMode | null, available: readonly AppMode[]): AppMode {
  if (saved && available.includes(saved)) return saved;
  return available[0] ?? 'customer';
}
