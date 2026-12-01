import { requireOptionalNativeModule } from 'expo';
import * as Device from 'expo-device';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { batteryAdvice, type BatteryAdvice } from '@/lib/riderOnline';

type BatteryModule = typeof import('expo-battery');

// Builds made before this feature don't contain the native module.
function loadBattery(): BatteryModule | null {
  if (Platform.OS !== 'android' || !requireOptionalNativeModule('ExpoBattery')) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-battery') as BatteryModule;
}

const Battery = loadBattery();

/**
 * Whether the phone may stop Dispatch to save battery, and what to change. Checked
 * while the rider is online, and again when they come back from Settings.
 */
export function useBatteryAdvice(enabled: boolean) {
  const [advice, setAdvice] = useState<BatteryAdvice | null>(null);

  const check = useCallback(async () => {
    if (!enabled || !Battery) {
      setAdvice(null);
      return;
    }
    const [optimisationOn, lowPowerOn] = await Promise.all([
      Battery.isBatteryOptimizationEnabledAsync().catch(() => null),
      Battery.isLowPowerModeEnabledAsync().catch(() => null),
    ]);
    setAdvice(batteryAdvice({ platform: Platform.OS, optimisationOn, lowPowerOn, manufacturer: Device.manufacturer }));
  }, [enabled]);

  useEffect(() => {
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => subscription.remove();
  }, [check]);

  /** Opens Android's battery optimisation list (no special permission needed). */
  const openSettings = useCallback(async () => {
    try {
      await Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
    } catch {
      await Linking.openSettings();
    }
  }, []);

  return { advice: advice?.show ? advice : null, openSettings };
}
