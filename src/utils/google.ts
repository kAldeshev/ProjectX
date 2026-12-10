// Google sign-in, shared by Drive backups and shared accounts. Each feature asks only for what it needs:
// Drive adds the «drive.file» permission, shared accounts need an ID token for Firebase (webClientId).
import { tr } from '../i18n';

const FIREBASE = require('../../app.json').expo.extra?.firebase ?? {};

export function googleLib(scopes: string[] = []) {
  const m = require('@react-native-google-signin/google-signin');
  m.GoogleSignin.configure({ scopes, ...(FIREBASE.webClientId ? { webClientId: FIREBASE.webClientId } : {}) });
  return m;
}

/** Explains a Google sign-in error in plain words. */
export function googleErrorText(e: any): string {
  const code = String(e?.code ?? '');
  const msg = String(e?.message ?? e ?? '');
  if (code === '10' || /DEVELOPER_ERROR/i.test(msg)) {
    return tr('Вход через Google ещё не настроен для этой версии приложения (нужен ключ в Google Cloud).');
  }
  if (code === '7' || /network/i.test(msg)) return tr('Нет связи с Google. Проверьте интернет.');
  if (/PLAY_SERVICES/i.test(code + msg)) return tr('На телефоне нет сервисов Google Play или их нужно обновить.');
  return msg;
}

/** Account chooser; returns the ID token, or null when the user cancels. */
export async function googleSignIn(): Promise<{ idToken: string | null; email: string; name: string | null } | null> {
  const { GoogleSignin, isSuccessResponse } = googleLib();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  // Forget the last account, so Google shows the account chooser instead of picking it silently.
  try { await GoogleSignin.signOut(); } catch {}
  const res = await GoogleSignin.signIn();
  if (!isSuccessResponse(res)) return null;
  return { idToken: res.data.idToken ?? null, email: res.data.user.email, name: res.data.user.name ?? null };
}
