// Registers this phone for push notifications and asks for permission. The token is
// sent only to our own server (register_push_token); it is never logged or shown.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Alert, Platform } from 'react-native';

import {
  ANDROID_CHANNEL_ID,
  declinedKey,
  isExpoPushToken,
  pushPlatform,
  pushPromptText,
  shouldAskForPush,
  type PermissionState,
  type PushRole,
} from '@/lib/push';
import { stopBackgroundSharing } from '@/lib/backgroundLocation';
import { supabase } from '@/lib/supabase';

let lastRegisteredToken: string | null = null;

/** Show notifications that arrive while the app is open, and set up the Android channel. */
export async function setUpNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    // Android 13+ needs a channel before it can show the permission prompt.
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Deliveries',
      importance: Notifications.AndroidImportance.HIGH,
      // No `sound`: the channel then uses the phone's normal notification sound.
      // ('default' here is read as a custom sound file that doesn't exist.)
      vibrationPattern: [0, 250, 250, 250],
      // Secure lock screens show only that Dispatch sent something, not the text.
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
}

async function permission(): Promise<PermissionState> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
}

function projectId(): string | null {
  const id = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

/**
 * Sends this phone's token to the server when notifications are allowed. Quietly does
 * nothing on simulators, on web, before `eas init`, or without permission.
 */
export async function registerThisDevice(): Promise<void> {
  try {
    const platform = pushPlatform(Platform.OS);
    const id = projectId();
    if (!platform || !id || !Device.isDevice || (await permission()) !== 'granted') return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    if (!isExpoPushToken(token)) return;
    const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: platform });
    if (!error) lastRegisteredToken = token;
  } catch {
    // Notifications are a convenience: the app works the same without them.
  }
}

async function declinedBefore(role: PushRole): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(declinedKey(role))) === 'yes';
  } catch {
    return false;
  }
}

/**
 * At the moment notifications become useful (a customer's first order, a rider going
 * online): explain in one line, then show the phone's own prompt. "Not now" is
 * remembered on this phone for that role.
 */
export async function offerNotifications(role: PushRole): Promise<void> {
  try {
    const state = await permission();
    if (state === 'granted') {
      await registerThisDevice();
      return;
    }
    if (!shouldAskForPush(state, await declinedBefore(role))) return;

    const { title, body } = pushPromptText(role);
    const allow = await new Promise<boolean>((resolve) => {
      Alert.alert(title, body, [
        { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Allow', onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) });
    });
    if (!allow) {
      await AsyncStorage.setItem(declinedKey(role), 'yes').catch(() => undefined);
      return;
    }
    const { status } = await Notifications.requestPermissionsAsync();
    if (status === 'granted') await registerThisDevice();
  } catch {
    // Never block the order or going online.
  }
}

/** Sign-out: stop location sharing and notifications to this phone, then end the session. */
export async function signOutAndStopNotifications(): Promise<void> {
  await stopBackgroundSharing();
  const token = lastRegisteredToken;
  lastRegisteredToken = null;
  if (token) {
    // Best effort, but don't let a slow network hold up signing out.
    await Promise.race([
      supabase.rpc('unregister_push_token', { p_token: token }),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]).catch(() => undefined);
  }
  await supabase.auth.signOut();
}
