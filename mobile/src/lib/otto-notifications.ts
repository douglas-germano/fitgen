import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { api, loadTokens } from '@/lib/api';

/**
 * Otto's notifications on the phone (Android and the Expo iPhone build).
 *
 * The server decides what to send and when (GET /notifications/agent). When it can push to this device
 * (`delivery: "push"`) it sends them by FCM/APNs; otherwise the phone schedules the same plan as local
 * notifications and replans whenever the app comes back to the foreground. Both arrive with the same
 * category, so the action buttons ("+250 ml", "Adiar 1h") work either way.
 */

export const OTTO_CHANNEL = 'otto';
const LOCAL_PREFIX = 'otto.';
/** Asked for by the person ("Adiar 1h"): a new plan must not take it away. */
const SNOOZE_PREFIX = 'otto.snooze.';

export type OttoPreferences = {
  enabled: boolean;
  workout: boolean;
  water: boolean;
  nutrition: boolean;
  streak: boolean;
  quiet_start: number;
  quiet_end: number;
  workout_minutes: number | null;
};

export type OttoNudge = {
  key: string;
  kind: 'workout' | 'water' | 'nutrition' | 'streak' | 'summary';
  category: string;
  fire_at: string;
  title: string;
  body: string;
  reason: string;
};

export type OttoPlan = {
  preferences: OttoPreferences;
  learned_workout_minutes: number | null;
  delivery: 'push' | 'local';
  nudges: OttoNudge[];
};

/** The platform name the backend stores this device under. */
export const pushPlatform = Platform.OS === 'ios' ? 'ios_apns' : 'android';

export const fetchOttoPlan = () => api<OttoPlan>(`/notifications/agent?platform=${pushPlatform}`);

export const saveOttoPreferences = (changes: Partial<OttoPreferences>) =>
  api<OttoPreferences>('/notifications/agent/preferences', { method: 'PUT', body: changes });

/** Channels (Android) and action buttons, registered once per launch. */
export async function setupOttoNotifications() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'FitGen', importance: AndroidImportance.DEFAULT });
    await Notifications.setNotificationChannelAsync(OTTO_CHANNEL, {
      name: 'Lembretes do Otto',
      description: 'Treino, água e refeições, no momento certo do seu dia.',
      importance: AndroidImportance.HIGH,
    });
  }
  const open = { opensAppToForeground: true };
  // Android runs these in the background task below. The Expo iPhone build has no such task, so there they
  // open the app, which is the only way the action is sure to run.
  const quiet = { opensAppToForeground: Platform.OS !== 'android' };
  await Promise.all([
    Notifications.setNotificationCategoryAsync('WATER', [
      { identifier: 'WATER_250', buttonTitle: '+250 ml', options: quiet },
      { identifier: 'WATER_500', buttonTitle: '+500 ml', options: quiet },
    ]),
    Notifications.setNotificationCategoryAsync('WORKOUT', [
      { identifier: 'WORKOUT_START', buttonTitle: 'Começar treino', options: open },
      { identifier: 'SNOOZE_1H', buttonTitle: 'Adiar 1h', options: quiet },
    ]),
    Notifications.setNotificationCategoryAsync('MEAL', [
      { identifier: 'MEAL_LOG', buttonTitle: 'Registrar refeição', options: open },
      { identifier: 'SNOOZE_1H', buttonTitle: 'Adiar 1h', options: quiet },
    ]),
  ]);
  if (Platform.OS === 'android') {
    await Notifications.registerTaskAsync(BACKGROUND_TASK).catch(error => console.warn('Otto task registration failed', error));
  }
}

let refreshing: Promise<OttoPlan | null> | null = null;

/** Fetches the plan and reschedules local notifications (only when the server isn't pushing to this phone). */
export function refreshOttoSchedule(): Promise<OttoPlan | null> {
  refreshing ??= (async () => {
    try {
      const plan = await fetchOttoPlan();
      await cancelLocalOtto(true);
      const { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted' || !plan.preferences.enabled || plan.delivery !== 'local') return plan;
      for (const nudge of plan.nudges) {
        const date = new Date(nudge.fire_at);
        if (date.getTime() <= Date.now()) continue;
        await Notifications.scheduleNotificationAsync({
          identifier: LOCAL_PREFIX + nudge.key,
          content: {
            title: nudge.title,
            body: nudge.body,
            sound: true,
            categoryIdentifier: nudge.category,
            data: { otto_key: nudge.key, category: nudge.category, kind: nudge.kind },
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: OTTO_CHANNEL },
        });
      }
      return plan;
    } catch (error) {
      console.warn('Otto schedule refresh failed', error);
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

// The old SwiftUI iPhone app (same bundle id) scheduled under this prefix: Otto's nudges plus repeating water and
// workout reminders. Installing the Expo build over it keeps them pending, so they fire next to Otto's own.
const LEGACY_SWIFT_PREFIX = 'fitgen.reminder.';

export async function cancelLocalOtto(keepSnoozed = false) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter(n => (n.identifier.startsWith(LOCAL_PREFIX) && !(keepSnoozed && n.identifier.startsWith(SNOOZE_PREFIX))) || n.identifier.startsWith(LEGACY_SWIFT_PREFIX))
    .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

const BACKGROUND_TASK = 'otto-notification-actions';
// The same tap can reach both the background task and the listener while the app is alive: run it once.
const handled = new Set<string>();

function isOtto(response: Notifications.NotificationResponse) {
  const data = (response.notification.request.content.data ?? {}) as Record<string, unknown>;
  return !!data.otto_key || String(data.link_type ?? '').startsWith('nudge:');
}

/** Actions that need no screen: log water, snooze. Returns true when it ran one. */
async function runQuietAction(response: Notifications.NotificationResponse, onWaterLogged?: () => void) {
  const { actionIdentifier: action, notification } = response;
  if (!['WATER_250', 'WATER_500', 'SNOOZE_1H'].includes(action)) return false;
  const id = `${notification.request.identifier}:${action}`;
  if (handled.has(id)) return true;
  handled.add(id);
  const { content } = notification.request;
  if (action === 'SNOOZE_1H') {
    await Notifications.scheduleNotificationAsync({
      identifier: `${SNOOZE_PREFIX}${Date.now()}`,
      content: {
        title: content.title ?? '', body: content.body ?? '', sound: true,
        categoryIdentifier: content.categoryIdentifier ?? undefined, data: content.data ?? {},
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3600, channelId: OTTO_CHANNEL },
    });
  } else {
    await loadTokens();  // the background task starts without the signed-in session in memory
    await api('/hydration/log', { method: 'POST', body: { amount_ml: action === 'WATER_250' ? 250 : 500 } })
      .then(() => onWaterLogged?.())
      .catch(error => console.warn('Water from notification failed', error));
    void refreshOttoSchedule();
  }
  // An action button doesn't always close its notification on Android.
  await Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => undefined);
  return true;
}

// Android: button taps that don't open the app (also when Android had closed it).
TaskManager.defineTask<Notifications.NotificationTaskPayload>(BACKGROUND_TASK, async ({ data }) => {
  if (data && 'actionIdentifier' in data && isOtto(data)) await runQuietAction(data);
});

/**
 * Runs a tapped notification or one of its buttons. Returns true when it was one of Otto's.
 * `onWaterLogged` lets the caller refresh cached hydration data.
 */
export async function handleOttoResponse(response: Notifications.NotificationResponse, onWaterLogged?: () => void) {
  if (!isOtto(response)) return false;
  if (await runQuietAction(response, onWaterLogged)) {
    if (response.actionIdentifier !== 'SNOOZE_1H' && Platform.OS !== 'android') router.push('/hydration');
    return true;
  }
  const { content } = response.notification.request;
  const data = (content.data ?? {}) as Record<string, unknown>;
  const category = String(content.categoryIdentifier || data.category || '');
  switch (response.actionIdentifier) {
    case 'WORKOUT_START':
      router.push('/workouts');
      break;
    case 'MEAL_LOG':
      router.push('/diet');
      break;
    default:
      if (category === 'WORKOUT') router.push('/workouts');
      else if (category === 'MEAL') router.push('/diet');
      else if (category === 'WATER') router.push('/hydration');
      else router.push('/notifications');
  }
  await Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => undefined);
  return true;
}
