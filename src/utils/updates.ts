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

interface UpdateState {
  latest: UpdateInfo | null;
  /** Whether the banner should show now. */
  banner: boolean;
  checking: boolean;
  error: string | null;
}

export const useUpdateStore = create<UpdateState>(() => ({ latest: null, banner: false, checking: false, error: null }));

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

export async function dismissUpdate() {
  const s = await readState();
  const latest = useUpdateStore.getState().latest;
  const next = { ...s, dismissedVersion: latest?.version, dismissedAt: Date.now() };
  await AsyncStorage.setItem(STATE_KEY, JSON.stringify(next));
  useUpdateStore.setState({ banner: false });
}

/** Opens the APK link: the browser downloads it and Android offers to install it. */
export function installUpdate(info: UpdateInfo) {
  Linking.openURL(info.url).catch(() => {});
}
