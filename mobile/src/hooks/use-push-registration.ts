import { useQueryClient } from '@tanstack/react-query';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { api } from '@/lib/api';
import { communityNotificationPath } from '@/lib/community';
import {
  cancelLocalOtto, handleOttoResponse, pushPlatform, refreshOttoSchedule, setupOttoNotifications,
} from '@/lib/otto-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let registeredToken: string | null = null;

/** Stops pushes to this phone for the account that is signing out. Call before clearing the tokens. */
export async function unregisterPushDevice() {
  await cancelLocalOtto().catch(() => undefined);
  if (!registeredToken) return;
  const token = registeredToken;
  registeredToken = null;
  await api('/notifications/unregister-device', { method: 'POST', body: { token } }).catch(() => undefined);
}

/**
 * Registers the native device token with the backend (FCM on Android, APNs on iPhone), sets up Otto's
 * channels and action buttons, runs taps on notifications, and keeps Otto's plan current. Push needs a
 * development/production build; Expo Go can't receive it.
 */
export function usePushRegistration(enabled: boolean) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const onWaterLogged = () => {
      void queryClient.invalidateQueries({ queryKey: ['hydration'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    };
    const respond = async (response: Notifications.NotificationResponse) => {
      Notifications.clearLastNotificationResponse();
      if (await handleOttoResponse(response, onWaterLogged)) return;
      const data = response.notification.request.content.data;
      const path = communityNotificationPath(data?.link_type, data?.link_id);
      if (path) router.push(path as `/community/activity/${string}`);
    };
    const last = Notifications.getLastNotificationResponse();
    if (last) void respond(last);
    const sub = Notifications.addNotificationResponseReceivedListener(response => void respond(response));
    return () => sub.remove();
  }, [enabled, queryClient]);

  useEffect(() => {
    if (!enabled || !Device.isDevice) return;

    (async () => {
      try {
        // Channels first: Android 13 only shows the permission prompt once a channel exists.
        await setupOttoNotifications();
        let { status } = await Notifications.getPermissionsAsync();
        if (status !== 'granted') {
          ({ status } = await Notifications.requestPermissionsAsync());
        }
        if (status !== 'granted') return;

        try {
          const token = await Notifications.getDevicePushTokenAsync();
          await api('/notifications/register-device', {
            method: 'POST',
            body: { token: token.data, platform: pushPlatform, device_name: Device.modelName ?? undefined },
          });
          registeredToken = String(token.data);
        } catch (error) {
          // No Firebase config / push entitlement in this build: Otto falls back to local notifications.
          console.warn('Push registration failed', error);
        }
        await refreshOttoSchedule();
      } catch (error) {
        console.warn('Notification setup failed', error);
      }
    })();

    // Replan when the user comes back: logging water or a meal removes reminders that stopped being true.
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refreshOttoSchedule();
    });
    return () => sub.remove();
  }, [enabled]);
}
