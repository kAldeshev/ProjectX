import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { tr } from '../i18n';
import { ReminderSettings } from '../types';

/**
 * Local reminders to record the day's spending. They are scheduled on the phone itself,
 * so no server or push service is involved and they work without internet.
 */

const CHANNEL_ID = 'reminders';
const REMINDER_TAG = 'moneycontrol-reminder';

export const DEFAULT_REMINDER: ReminderSettings = { enabled: false, hour: 21, minute: 0, days: [1, 2, 3, 4, 5, 6, 7] };

const MESSAGES = [
  'Запишите сегодняшние траты — это займёт минуту.',
  'Были расходы сегодня? Внесите их, пока помните.',
  'Минутка учёта: что сегодня купили?',
];

let handlerSet = false;
function ensureHandler() {
  if (handlerSet) return;
  handlerSet = true;
  // Show the reminder even when the app happens to be open.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false,
    }),
  });
}

/** Asks for permission to notify, once. Returns whether reminders can be shown. */
export async function requestReminderPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** Replaces the scheduled reminders with ones matching the settings (or none when off). */
export async function applyReminders(r: ReminderSettings | undefined): Promise<void> {
  if (Platform.OS === 'web') return;
  ensureHandler();
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter(n => n.content.data?.tag === REMINDER_TAG)
      .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (!r?.enabled || r.days.length === 0) return;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: tr('Напоминания о записи трат'),
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const content = (i: number) => ({
    title: 'MoneyControl',
    body: tr(MESSAGES[i % MESSAGES.length]),
    data: { tag: REMINDER_TAG },
  });

  if (r.days.length === 7) {
    await Notifications.scheduleNotificationAsync({
      content: content(0),
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: r.hour, minute: r.minute, channelId: CHANNEL_ID },
    });
    return;
  }
  // One weekly reminder per chosen day. Ours run Monday = 1 … Sunday = 7; the system's
  // week starts on Sunday = 1.
  await Promise.all(r.days.map((day, i) => Notifications.scheduleNotificationAsync({
    content: content(i),
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      weekday: day === 7 ? 1 : day + 1,
      hour: r.hour, minute: r.minute, channelId: CHANNEL_ID,
    },
  })));
}
