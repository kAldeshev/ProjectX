import { tr } from '../i18n';
// Google Drive copies (Android). The user signs in with their Google account once; after that each
// backup is also uploaded to a folder the app creates in their Drive. The app asks only for the
// «drive.file» permission: it sees the files it made itself and nothing else in the Drive.
// Needs an Android OAuth client in Google Cloud for this app's package and signing key (see
// docs/google-drive-setup.md); without it the sign-in fails with DEVELOPER_ERROR.
import { Platform } from 'react-native';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER_NAME = 'MoneyDaily backups';
const OLD_FOLDER_NAME = 'MoneyControl backups'; // name before the app was renamed
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,createdTime';

export const driveSupported = Platform.OS === 'android';

export interface DriveFile { id: string; name: string; size: number; createdTime: string }

import { googleLib } from './google';

const lib = () => googleLib([DRIVE_SCOPE]);

/** Explains a sign-in or Drive error in plain words. */
export function driveErrorText(e: any): string {
  const code = String(e?.code ?? '');
  const msg = String(e?.message ?? e ?? '');
  if (code === '10' || /DEVELOPER_ERROR/i.test(msg)) {
    return tr('Вход через Google ещё не настроен для этой версии приложения (нужен ключ в Google Cloud).');
  }
  if (code === '7' || /network/i.test(msg)) return tr('Нет связи с Google. Проверьте интернет.');
  if (/PLAY_SERVICES/i.test(code + msg)) return tr('На телефоне нет сервисов Google Play или их нужно обновить.');
  if (/401|invalid_grant|unauthor/i.test(msg)) return tr('Доступ к Google Диску истёк. Подключите его заново.');
  return msg || tr('Не удалось связаться с Google Диском.');
}

/** Asks the user to choose a Google account and allow access. Returns the email, or null if cancelled. */
export async function connectDrive(): Promise<string | null> {
  const { GoogleSignin, isSuccessResponse } = lib();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  // Forget the last account, so Google shows the account chooser instead of picking it silently.
  try { await GoogleSignin.signOut(); } catch {}
  const res = await GoogleSignin.signIn();
  if (!isSuccessResponse(res)) return null;
  // Older accounts may have signed in without the Drive permission: ask for it explicitly.
  if (!(res.data.scopes ?? []).includes(DRIVE_SCOPE)) {
    const more = await GoogleSignin.addScopes({ scopes: [DRIVE_SCOPE] });
    if (!more || more.type !== 'success') return null;
  }
  return res.data.user.email;
}

export async function disconnectDrive() {
  try { await lib().GoogleSignin.signOut(); } catch {}
}

async function accessToken(): Promise<string> {
  const { GoogleSignin } = lib();
  const silent = await GoogleSignin.signInSilently();
  if (silent.type !== 'success') throw new Error(tr('401: нужно войти в Google заново'));
  // Shared accounts may have signed in with another Google account since: Drive must use its own.
  const expected = require('../store/useSettingsStore').useSettingsStore.getState().settings.backup?.drive?.email;
  const current = silent.data?.user?.email;
  if (expected && current && expected.toLowerCase() !== current.toLowerCase()) {
    throw new Error(tr('Google Диск подключён к {email}, а сейчас выбран другой аккаунт. Подключите Google Диск заново.', { email: expected }));
  }
  return (await GoogleSignin.getTokens()).accessToken;
}

async function call(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  if (!res.ok) {
    const text = await res.text();
    let reason = '';
    try { const j = JSON.parse(text); reason = `${j?.error?.errors?.[0]?.reason ?? ''} ${j?.error?.status ?? ''} ${j?.error?.details?.[0]?.reason ?? ''}`; } catch {}
    if (/accessNotConfigured|SERVICE_DISABLED/i.test(reason + text)) {
      throw new Error(tr('В проекте Google Cloud не включён Google Drive API. Откройте console.cloud.google.com → APIs & Services → Library → Google Drive API → Enable и подождите пару минут.'));
    }
    if (/insufficientPermissions|SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(reason + text)) {
      throw new Error(tr('Приложению не выдан доступ к Google Диску. Отключите Google Диск, подключите заново и разрешите доступ к файлам.'));
    }
    throw new Error(tr('Google Диск ответил {status}: {v0}', { status: res.status, v0: text.slice(0, 200) }));
  }
  return res;
}

/** The app's folder in the Drive, created on first use. Returns its id. */
async function folderId(token: string, known?: string): Promise<string> {
  if (known) {
    try {
      const r = await call(token, `${API}/files/${known}?fields=id,name,trashed`);
      const f = await r.json();
      if (!f.trashed) {
        if (f.name === OLD_FOLDER_NAME) await renameFolder(token, known);
        return known;
      }
    } catch {}
  }
  for (const name of [FOLDER_NAME, OLD_FOLDER_NAME]) {
    const q = encodeURIComponent(`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const found = await (await call(token, `${API}/files?q=${q}&fields=files(id)&spaces=drive`)).json();
    if (found.files?.length) {
      if (name === OLD_FOLDER_NAME) await renameFolder(token, found.files[0].id);
      return found.files[0].id;
    }
  }
  const made = await (await call(token, `${API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  })).json();
  return made.id;
}

/** Folders made before the app was renamed get the new name; a failed rename is harmless. */
async function renameFolder(token: string, id: string) {
  try {
    await call(token, `${API}/files/${id}?fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME }),
    });
  } catch {}
}

/** Copies in the app's Drive folder, newest first. */
export async function listDriveBackups(knownFolder?: string): Promise<{ folderId: string; files: DriveFile[] }> {
  const token = await accessToken();
  const id = await folderId(token, knownFolder);
  const q = encodeURIComponent(`'${id}' in parents and trashed=false`);
  const r = await (await call(token, `${API}/files?q=${q}&orderBy=createdTime desc&pageSize=200&fields=files(id,name,size,createdTime)`)).json();
  return { folderId: id, files: (r.files ?? []).map((f: any) => ({ ...f, size: Number(f.size ?? 0) })) };
}

/**
 * Uploads one copy and keeps the newest `keep` automatic copies in the folder (copies made by hand
 * stay). Returns the folder id, so the caller can remember it.
 */
export async function uploadToDrive(name: string, text: string, keep: number, knownFolder?: string): Promise<string> {
  const token = await accessToken();
  const id = await folderId(token, knownFolder);
  const boundary = `mc${Date.now()}`;
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name, parents: [id], mimeType: 'application/json' }) +
    `\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${text}\r\n--${boundary}--`;
  await call(token, UPLOAD, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
  try {
    const q = encodeURIComponent(`'${id}' in parents and trashed=false`);
    const r = await (await call(token, `${API}/files?q=${q}&orderBy=createdTime desc&pageSize=500&fields=files(id,name)`)).json();
    const auto = (r.files ?? []).filter((f: any) => /^moneycontrol_\d{4}-\d{2}-\d{2}_\d{6}\.json$/.test(f.name));
    for (const f of auto.slice(keep)) await call(token, `${API}/files/${f.id}`, { method: 'DELETE' });
  } catch {}
  return id;
}

export async function downloadDriveFile(id: string): Promise<string> {
  const token = await accessToken();
  return (await call(token, `${API}/files/${id}?alt=media`)).text();
}
