import { Platform, Vibration } from 'react-native';
import { useSettingsStore } from '../store/useSettingsStore';

// Haptics are reserved for meaningful moments: commit (save), selection change, success / error.
// The native module is loaded lazily so a build without it (or the web) silently skips feedback.
let H: any = null;
if (Platform.OS !== 'web') {
  try { H = require('expo-haptics'); } catch { H = null; }
}

// Settings → «Вибрация» turns all of it off.
const on = () => useSettingsStore.getState().settings.vibrationEnabled !== false;
const run = (fn: () => Promise<void> | void) => { if (!on()) return; try { fn()?.catch?.(() => {}); } catch {} };

export const haptic = {
  /** Toggling a switch, changing a tab or segment. */
  selection: () => H && run(() => H.selectionAsync()),
  /** Pressing a primary floating button. */
  light: () => H && run(() => H.impactAsync(H.ImpactFeedbackStyle.Light)),
  /** A firmer press: long-press menus, snapping a sheet. */
  medium: () => H && run(() => H.impactAsync(H.ImpactFeedbackStyle.Medium)),
  /** Something was saved. */
  success: () => H && run(() => H.notificationAsync(H.NotificationFeedbackType.Success)),
  warning: () => H && run(() => H.notificationAsync(H.NotificationFeedbackType.Warning)),
  error: () => H && run(() => H.notificationAsync(H.NotificationFeedbackType.Error)),
  /** A key of the calculator. */
  key: () => Platform.OS !== 'web' && run(() => Vibration.vibrate(8)),
};
