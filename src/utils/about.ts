// «О программе»: support address, store links, sharing, rating and the «wrong translation» letter.
// Fill in the empty values when they exist — the rows that need them work as soon as they are set.
import { Linking, Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { tr } from '../i18n';
import { Alert } from '../components/AppAlert';
import { APP_VERSION } from './updates';
import { useSettingsStore } from '../store/useSettingsStore';

/** The official support address (requests, deleting statistics, translation errors). */
export const SUPPORT_EMAIL = '';
/** Android package (app.json → android.package). */
export const ANDROID_PACKAGE = 'com.moneycontrol.app';
/** The App Store number of the iOS app (apps.apple.com/app/id<number>) — none yet. */
export const APP_STORE_ID = '';
/** Where the privacy policy is published. */
export const PRIVACY_URL = 'https://kaldeshev.github.io/ProjectX/privacy.html';

const PLAY_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
const APP_STORE_URL = APP_STORE_ID ? `https://apps.apple.com/app/id${APP_STORE_ID}` : '';

/** The store link for this phone: App Store on an iPhone (once the app is there), otherwise Google Play. */
export const storeUrl = () => (Platform.OS === 'ios' && APP_STORE_URL ? APP_STORE_URL : PLAY_URL);

const open = (url: string) => Linking.openURL(url).catch(() => Alert.alert(tr('Не удалось открыть ссылку'), url));

export async function shareApp() {
  const url = storeUrl();
  const message = tr('MoneyControl — учёт личных финансов: {url}', { url });
  if (Platform.OS === 'web') {
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (nav?.share) { try { await nav.share({ text: message }); return; } catch {} }
    await Clipboard.setStringAsync(message).catch(() => {});
    Alert.alert(tr('Ссылка скопирована'), url);
    return;
  }
  Share.share({ message }).catch(() => {});
}

/** Opens the app's page in the store, where it can be rated. */
export function rateApp() {
  if (Platform.OS === 'android') {
    Linking.openURL(`market://details?id=${ANDROID_PACKAGE}`).catch(() => open(PLAY_URL));
  } else if (Platform.OS === 'ios' && APP_STORE_ID) {
    Linking.openURL(`itms-apps://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`).catch(() => open(`${APP_STORE_URL}?action=write-review`));
  } else {
    open(PLAY_URL);
  }
}

export const openPrivacy = () => open(PRIVACY_URL);

export function writeSupport() {
  if (!SUPPORT_EMAIL) { Alert.alert(tr('Почта поддержки'), tr('Адрес поддержки пока не указан.')); return; }
  open(`mailto:${SUPPORT_EMAIL}`);
}

/** System, phone model and languages: what a translation report needs to be reproduced. */
export function deviceInfo() {
  const c: any = Platform.constants ?? {};
  let system = '', model = '';
  if (Platform.OS === 'android') {
    system = `Android ${c.Release ?? ''} (API ${Platform.Version})`;
    model = [c.Manufacturer ?? c.Brand, c.Model].filter(Boolean).join(' ');
  } else if (Platform.OS === 'ios') {
    system = `iOS ${Platform.Version}`;
    model = c.interfaceIdiom === 'pad' ? 'iPad' : 'iPhone';
  } else {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    system = /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Web';
    model = /Electron/.test(ua) ? 'Desktop app' : 'Browser';
  }
  let device = '';
  try { device = Intl.DateTimeFormat().resolvedOptions().locale; } catch {}
  const app = useSettingsStore.getState().settings.language ?? '';
  return { system, model, language: `${app}${device ? ` (device: ${device})` : ''}` };
}

/** «Неправильный перевод»: explains, then opens the mail app with the letter filled in. */
export function reportTranslation() {
  const d = deviceInfo();
  const body = [
    `System: ${d.system}`,
    `Phone model: ${d.model}`,
    `Language localization: ${d.language}`,
    `App version: ${APP_VERSION}`,
    '',
    '',
  ].join('\n');
  Alert.alert(
    tr('Неправильный перевод'),
    tr('Откроется ваша почта с готовым письмом. Напишите, где ошибка и как правильно, — по возможности приложите снимок экрана.') + '\n\n' + body.trim(),
    [
      { text: tr('Отмена'), style: 'cancel' },
      {
        text: tr('Открыть почту'),
        onPress: () => open(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('MoneyControl request-translation')}&body=${encodeURIComponent(body)}`),
      },
    ],
  );
}
