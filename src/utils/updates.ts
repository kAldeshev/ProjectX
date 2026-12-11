// New versions of the Android app, which is installed from an APK rather than a store.
// The app reads a small description of the latest version from a public address
// (app.json → expo.extra.updateUrl) and, when it is newer, offers to download it.
// Two formats are understood:
//   • a GitHub release: https://api.github.com/repos/<owner>/<repo>/releases/latest
//   • a JSON file: { "version": "1.2.0", "url": "https://…/MoneyControl-1.2.0.apk", "notes": "…" }
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Platform } from 'react-native';
import { tr } from '../i18n';
import { create } from 'zustand';

const appJson = require('../../app.json');
export const APP_VERSION: string = appJson.expo.version;
const UPDATE_URL: string = appJson.expo.extra?.updateUrl ?? '';

const STATE_KEY = '@update_check_v1';
const CHECK_EVERY_MS = 12 * 3600_000;
/** A dismissed banner comes back after a week (or at once for an even newer version). */
const SNOOZE_MS = 7 * 86400_000;
const TIMEOUT_MS = 10_000;

export interface UpdateInfo {
  version: string;
  url: string;
  notes: string;
}

interface Persisted {
  checkedAt: number;
  latest: UpdateInfo | null;
  dismissedVersion?: string;
  dismissedAt?: number;
}

export type DownloadState = 'idle' | 'downloading' | 'installing' | 'error';

interface UpdateState {
  latest: UpdateInfo | null;
  /** Whether the banner should show now. */
  banner: boolean;
  checking: boolean;
  error: string | null;
  /** The new APK being downloaded inside the app: 0…1. */
  download: DownloadState;
  progress: number;
  downloadError: string | null;
}

export const useUpdateStore = create<UpdateState>(() => ({
  latest: null, banner: false, checking: false, error: null, download: 'idle', progress: 0, downloadError: null,
}));

export const updatesConfigured = Platform.OS === 'android' && !!UPDATE_URL;

/** 1.10.0 > 1.9.3; a missing part counts as 0. */
export function isNewer(a: string, b: string) {
  const pa = a.replace(/^v/i, '').split(/[.\-+]/).map(n => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split(/[.\-+]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

export function parseManifest(data: any): UpdateInfo | null {
  if (!data) return null;
  if (data.tag_name) {
    const apk = (data.assets ?? []).find((a: any) => /\.apk$/i.test(a.name ?? ''));
    return {
      version: String(data.tag_name).replace(/^v/i, ''),
      url: apk?.browser_download_url ?? data.html_url,
      notes: String(data.body ?? '').trim(),
    };
  }
  if (data.version && data.url) {
    return { version: String(data.version).replace(/^v/i, ''), url: String(data.url), notes: String(data.notes ?? '').trim() };
  }
  return null;
}

async function readState(): Promise<Persisted> {
  try {
    const raw = await AsyncStorage.getItem(STATE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { checkedAt: 0, latest: null };
}

function show(s: Persisted) {
  const latest = s.latest && isNewer(s.latest.version, APP_VERSION) ? s.latest : null;
  const snoozed = !!latest && s.dismissedVersion === latest.version && Date.now() - (s.dismissedAt ?? 0) < SNOOZE_MS;
  useUpdateStore.setState({ latest, banner: !!latest && !snoozed });
}

/** On start and on return to the app; goes to the network at most every 12 hours unless forced. */
export async function checkForUpdate(force = false): Promise<UpdateInfo | null> {
  if (!updatesConfigured) return null;
  const s = await readState();
  show(s);
  if (!force && Date.now() - s.checkedAt < CHECK_EVERY_MS) return useUpdateStore.getState().latest;
  useUpdateStore.setState({ checking: true, error: null });
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const res = await fetch(UPDATE_URL, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    clearTimeout(timer);
    // 404: the repository has no releases yet, so there is nothing newer.
    if (!res.ok && res.status !== 404) throw new Error(tr('Сервер ответил {status}', { status: res.status }));
    const latest = res.ok ? parseManifest(await res.json()) : null;
    const next: Persisted = { ...s, checkedAt: Date.now(), latest };
    await AsyncStorage.setItem(STATE_KEY, JSON.stringify(next));
    show(next);
    return useUpdateStore.getState().latest;
  } catch (e: any) {
    useUpdateStore.setState({ error: e?.name === 'AbortError' ? tr('Нет ответа. Проверьте интернет.') : String(e?.message ?? e) });
    return null;
  } finally {
    useUpdateStore.setState({ checking: false });
  }
}

export interface ReleaseEntry { version: string; date: string; notes: string }

/** Every published version with what changed in it, newest first (from the GitHub releases list). */
export async function fetchReleaseHistory(): Promise<ReleaseEntry[]> {
  const listUrl = UPDATE_URL.replace(/\/releases\/latest\/?$/, '/releases?per_page=50');
  if (listUrl === UPDATE_URL) {
    // A plain JSON manifest describes only the latest version.
    const latest = useUpdateStore.getState().latest ?? (await readState()).latest;
    return latest ? [{ version: latest.version, date: '', notes: latest.notes }] : [];
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(listUrl, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(tr('Сервер ответил {status}', { status: res.status }));
    const list: any[] = await res.json();
    return list
      .filter(r => !r.draft && !r.prerelease && /^v?\d/.test(String(r.tag_name ?? '')))
      .map(r => ({ version: String(r.tag_name).replace(/^v/i, ''), date: String(r.published_at ?? ''), notes: String(r.body ?? '').trim() }))
      .sort((a, b) => (isNewer(a.version, b.version) ? -1 : isNewer(b.version, a.version) ? 1 : 0));
  } catch (e: any) {
    throw new Error(e?.name === 'AbortError' ? tr('Нет ответа. Проверьте интернет.') : String(e?.message ?? e));
  } finally {
    clearTimeout(timer);
  }
}

export async function dismissUpdate() {
  const s = await readState();
  const latest = useUpdateStore.getState().latest;
  const next = { ...s, dismissedVersion: latest?.version, dismissedAt: Date.now() };
  await AsyncStorage.setItem(STATE_KEY, JSON.stringify(next));
  useUpdateStore.setState({ banner: false });
}

let task: any = null;

/** Downloads the new APK inside the app, showing progress, then hands it to the Android installer.
 *  Android always asks the user to confirm the install (and, the first time, to allow installs from this app). */
export async function installUpdate(info: UpdateInfo) {
  if (Platform.OS !== 'android' || !/\.apk(\?|$)/i.test(info.url)) {
    Linking.openURL(info.url).catch(() => {});
    return;
  }
  if (useUpdateStore.getState().download === 'downloading') return;
  const FS = require('expo-file-system/legacy');
  const IntentLauncher = require('expo-intent-launcher');
  const file = `${FS.cacheDirectory}update-${info.version}.apk`;
  useUpdateStore.setState({ download: 'downloading', progress: 0, downloadError: null, banner: false });
  try {
    // Old downloads are not needed any more.
    const names: string[] = await FS.readDirectoryAsync(FS.cacheDirectory).catch(() => []);
    await Promise.all(names.filter(n => /^update-.*\.apk$/.test(n) && n !== `update-${info.version}.apk`)
      .map(n => FS.deleteAsync(FS.cacheDirectory + n, { idempotent: true })));
    await FS.deleteAsync(file, { idempotent: true });
    task = FS.createDownloadResumable(info.url, file, {}, (p: any) => {
      if (p.totalBytesExpectedToWrite > 0) useUpdateStore.setState({ progress: p.totalBytesWritten / p.totalBytesExpectedToWrite });
    });
    const res = await task.downloadAsync();
    task = null;
    if (!res) { useUpdateStore.setState({ download: 'idle', progress: 0 }); return; } // cancelled
    if (res.status < 200 || res.status >= 300) throw new Error(tr('Сервер ответил {status}', { status: res.status }));
    useUpdateStore.setState({ download: 'installing', progress: 1 });
    const uri = await FS.getContentUriAsync(res.uri);
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: uri, type: 'application/vnd.android.package-archive', flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    });
    useUpdateStore.setState({ download: 'idle', progress: 0 });
  } catch (e: any) {
    task = null;
    useUpdateStore.setState({ download: 'error', downloadError: String(e?.message ?? e) });
  }
}

export async function cancelUpdateDownload() {
  const t = task;
  task = null;
  try { await t?.cancelAsync(); } catch {}
  useUpdateStore.setState({ download: 'idle', progress: 0 });
}

export function clearUpdateError() {
  useUpdateStore.setState({ download: 'idle', downloadError: null });
}
