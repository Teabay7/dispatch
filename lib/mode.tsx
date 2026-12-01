import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useSession } from '@/lib/session';
import { pickMode, type AppMode } from '@/lib/modeChoice';

export type { AppMode } from '@/lib/modeChoice';

const STORAGE_KEY = 'dispatch.mode';

type ModeState = {
  mode: AppMode;
  /** The modes this account can use (one per role it holds, any status). */
  available: AppMode[];
  setMode: (mode: AppMode) => void;
};

const ModeContext = createContext<ModeState | null>(null);

/**
 * Which side of the app is showing: Customer or Rider. Only changes the tabs
 * and the home screen; it grants nothing (roles and suspensions are enforced by
 * the server). The last choice is remembered on this phone.
 */
export function ModeProvider({ children }: { children: ReactNode }) {
  const { roles } = useSession();
  const available = useMemo<AppMode[]>(
    () => (['customer', 'rider'] as const).filter((m) => roles.some((r) => r.role === m)),
    [roles],
  );
  const [saved, setSaved] = useState<AppMode | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((value) => {
        if (value === 'customer' || value === 'rider') setSaved((current) => current ?? value);
      })
      .catch(() => {});
  }, []);

  const setMode = useCallback((next: AppMode) => {
    setSaved(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  }, []);

  const value = useMemo(() => ({ mode: pickMode(saved, available), available, setMode }), [saved, available, setMode]);
  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>;
}

export function useMode(): ModeState {
  const value = useContext(ModeContext);
  if (!value) throw new Error('useMode must be used inside ModeProvider');
  return value;
}
