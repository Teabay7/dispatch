import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { routeForNotification } from '@/lib/push';
import { registerThisDevice, setUpNotifications } from '@/lib/pushDevice';

/**
 * Root-level push setup: shows notifications while the app is open, keeps this phone's
 * token registered for the signed-in user, and opens the right screen when one is
 * tapped (also when the tap started the app).
 */
export function usePushNotifications(userId: string | null, ready: boolean) {
  useEffect(() => {
    setUpNotifications().catch(() => undefined);
  }, []);

  // Refresh the token for whoever is signed in (it moves if the phone changes account).
  useEffect(() => {
    if (userId && ready) registerThisDevice();
  }, [userId, ready]);

  const lastResponse = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!lastResponse || !userId || !ready) return;
    const id = lastResponse.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;
    const route = routeForNotification(lastResponse.notification.request.content.data);
    if (route.pathname === '/') router.navigate('/');
    else router.push(route);
  }, [lastResponse, userId, ready]);
}
