// Background location for online riders: an Android location foreground service with
// its own notification. It is started ONLY from the rider's own "Go online" tap while
// the app is on screen (never from this task, a push, or restoring the app), and it
// stops when the rider goes offline, signs out, or the server refuses.
//
// The task below runs with the screen off. It refreshes the sign-in itself (timers may
// not run in the background), keeps going through network drops, and stops when the
// sign-in is gone or the server refuses. It logs fixed codes only: never coordinates,
// tokens, addresses or phone numbers.
import { requireOptionalNativeModule } from 'expo';
import * as Location from 'expo-location';
import { AppState, Platform } from 'react-native';

import {
  BACKGROUND_UPDATES,
  bgLog,
  classifySendError,
  classifySessionError,
  newestLocation,
  SERVICE_NOTIFICATION,
  sessionNeedsRefresh,
  shouldSendLocation,
  trackingMode,
  type BgLogCode,
  type Sent,
} from '@/lib/riderOnline';
import { supabase } from '@/lib/supabase';

export const LOCATION_TASK = 'dispatch-rider-location';

type TaskManagerModule = typeof import('expo-task-manager');

// Builds made before this feature don't contain the native module; importing the
// package there would crash, so load it only when it is present.
function loadTaskManager(): TaskManagerModule | null {
  if (Platform.OS !== 'android' || !requireOptionalNativeModule('ExpoTaskManager')) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-task-manager') as TaskManagerModule;
}

const TaskManager = loadTaskManager();

/** True when this build can share location with the screen off. */
export const backgroundSharingAvailable =
  trackingMode({ platform: Platform.OS, serviceAvailable: TaskManager !== null }) === 'background';

// --- Status for the open app ------------------------------------------------------

export type BackgroundEvent =
  | { type: 'sent'; at: number }
  | { type: 'failing' }
  | { type: 'stopped'; reason: 'refused' | 'no_session' };

const listeners = new Set<(e: BackgroundEvent) => void>();

export function onBackgroundEvent(listener: (e: BackgroundEvent) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(e: BackgroundEvent) {
  for (const l of listeners) l(e);
}

/** The only place this module writes to the console: fixed codes, nothing else. */
function log(code: BgLogCode) {
  console.warn(bgLog(code));
}

// --- The task ---------------------------------------------------------------------

let lastSent: Sent | null = null;

type SessionCheck = { verdict: 'ok'; userId: string } | { verdict: 'retry' } | { verdict: 'stop_no_session' };

async function freshSession(): Promise<SessionCheck> {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    return classifySessionError(error) === 'retry' ? { verdict: 'retry' } : { verdict: 'stop_no_session' };
  }
  let session = data.session;
  if (!session) return { verdict: 'stop_no_session' };
  if (sessionNeedsRefresh(session.expires_at, Date.now())) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.error) {
      return classifySessionError(refreshed.error) === 'retry' ? { verdict: 'retry' } : { verdict: 'stop_no_session' };
    }
    if (!refreshed.data.session) return { verdict: 'stop_no_session' };
    session = refreshed.data.session;
  }
  return { verdict: 'ok', userId: session.user.id };
}

async function stopFromTask(reason: 'refused' | 'no_session') {
  log(reason === 'refused' ? 'stop_refused' : 'stop_no_session');
  await stopBackgroundSharing();
  emit({ type: 'stopped', reason });
}

/** Handles one batch of positions from Android. Exported for the task only. */
export async function handleBackgroundLocations(locations: Location.LocationObject[]): Promise<void> {
  const latest = newestLocation(locations);
  if (!latest) return;
  const fix = {
    lat: latest.coords.latitude,
    lng: latest.coords.longitude,
    accuracyM: latest.coords.accuracy ?? null,
    at: latest.timestamp,
  };
  if (!shouldSendLocation(lastSent, fix)) return;

  const session = await freshSession();
  if (session.verdict === 'stop_no_session') return stopFromTask('no_session');
  if (session.verdict === 'retry') {
    log('retry_session');
    emit({ type: 'failing' });
    return;
  }

  const { error } = await supabase
    .from('rider_locations')
    .upsert(
      { rider_id: session.userId, lat: fix.lat, lng: fix.lng, accuracy_m: fix.accuracyM },
      { onConflict: 'rider_id' },
    );
  if (error) {
    if (classifySendError(error) === 'stop_refused') return stopFromTask('refused');
    log('retry_send'); // network drop: keep sharing, the next position tries again
    emit({ type: 'failing' });
    return;
  }
  lastSent = { lat: fix.lat, lng: fix.lng, at: fix.at };
  emit({ type: 'sent', at: fix.at });
}

if (TaskManager) {
  TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
    if (error) {
      log('task_error');
      return;
    }
    try {
      await handleBackgroundLocations(data?.locations ?? []);
    } catch {
      log('task_error');
    }
  });
}

// --- Start and stop ---------------------------------------------------------------

/** The only reason the service may start. */
export type StartTrigger = 'go_online_tap';

/**
 * Starts the location service. Call ONLY from the rider's own "Go online" tap (or
 * "Share in background" tap) while the app is on screen. Android also refuses to start
 * it from the background.
 */
export async function startBackgroundSharingFromTap(trigger: StartTrigger): Promise<void> {
  if (trigger !== 'go_online_tap') throw new Error('not_from_tap');
  if (!backgroundSharingAvailable) throw new Error('unavailable');
  if (AppState.currentState !== 'active') throw new Error('not_visible');
  lastSent = null;
  try {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: BACKGROUND_UPDATES.timeIntervalMs,
      distanceInterval: BACKGROUND_UPDATES.distanceIntervalM,
      pausesUpdatesAutomatically: false,
      foregroundService: {
        notificationTitle: SERVICE_NOTIFICATION.title,
        notificationBody: SERVICE_NOTIFICATION.body,
        notificationColor: SERVICE_NOTIFICATION.color,
        killServiceOnDestroy: false,
      },
    });
  } catch (e) {
    log('start_failed');
    throw e;
  }
}

/** Stops the service if it runs. Safe to call any time (sign-out, going offline). */
export async function stopBackgroundSharing(): Promise<void> {
  lastSent = null;
  if (!TaskManager) return;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK);
    }
  } catch {
    log('stop_error');
  }
}

export async function isBackgroundSharing(): Promise<boolean> {
  if (!TaskManager) return false;
  try {
    return await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    return false;
  }
}
