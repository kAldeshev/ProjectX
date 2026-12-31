// Wi-Fi sync with the desktop app's server (desktop/server.js).
// Each run sends local records changed since the last successful push, then applies what the
// server has that is newer. Conflicts: the newer updatedAt wins, per record (per field for settings).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { AppSettings } from '../types';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { useNotesStore } from '../store/useNotesStore';
import { useSettingsStore, LOCAL_SETTINGS } from '../store/useSettingsStore';
import { tr } from '../i18n';
import { addTombstones, getTombstones, stamp, SyncCollection } from '../store/syncMeta';
import { sealRequest } from './secure';

const SYNC_KEY = '@sync_v1';
const REQUEST_TIMEOUT_MS = 15000;
const PING_TIMEOUT_MS = 3000;
const AFTER_CHANGE_DELAY_MS = 2000;
const POLL_INTERVAL_MS = 30000;

export interface PairInfo {
  serverId: string;
  hosts: string[];
  port: number;
  token: string;
  /** 2: the key was read from the screen and messages are encrypted. Older pairs sent the key itself. */
  v?: number;
}

interface Persisted {
  pair: PairInfo | null;
  since: number;      // server revision we have everything up to
  lastPush: number;   // local time of the last successful push
  activeUrl: string | null;
  lastSyncAt: number | null;
  /** 1: everything was sent again once, for the partners' operations earlier versions skipped. */
  resentV?: number;
}

export type SyncStatus = 'off' | 'syncing' | 'ok' | 'error';

interface SyncState extends Persisted {
  status: SyncStatus;
  error: string | null;
}

const EMPTY: Persisted = { pair: null, since: 0, lastPush: 0, activeUrl: null, lastSyncAt: null, resentV: 1 };

export const useSyncStore = create<SyncState>(() => ({ ...EMPTY, status: 'off', error: null }));

// Set by desktop/preload.js when running inside the Electron shell.
const desktop = (globalThis as any).mmDesktop as { serverUrl: string | null } | undefined;
export const isDesktopApp = !!desktop?.serverUrl;

function save(patch: Partial<Persisted>) {
  useSyncStore.setState(patch);
  const s = useSyncStore.getState();
  const persisted: Persisted = {
    pair: s.pair, since: s.since, lastPush: s.lastPush, activeUrl: s.activeUrl, lastSyncAt: s.lastSyncAt, resentV: s.resentV,
  };
  AsyncStorage.setItem(SYNC_KEY, JSON.stringify(persisted));
}

// ---------- wire format ----------

interface WireRecord {
  id: string;
  updatedAt: number;
  deleted?: boolean;
  data?: any;
}
type Changes = Record<string, WireRecord[]>;

interface ListCollection {
  get: () => any[];
  set: (items: any[]) => void;
  toWire: (item: any) => any;
  fromWire: (remote: any, local: any | undefined) => any;
}

const plain = (item: any) => item;
const LIST_COLLECTIONS: Record<SyncCollection, ListCollection> = {
  transactions: {
    get: () => useTransactionsStore.getState().transactions,
    set: items => useTransactionsStore.getState().replaceFromSync(items),
    // Photos stay on the device that took them.
    toWire: ({ photoUri, receivedAt, ...rest }) => rest,
    fromWire: (remote, local) => (local?.photoUri ? { ...remote, photoUri: local.photoUri } : remote),
  },
  accounts: {
    get: () => useAccountsStore.getState().accounts,
    set: items => useAccountsStore.getState().replaceFromSync({ accounts: items }),
    // The balance is derived from the opening balance and the transactions on each device.
    toWire: ({ balance, ...rest }) => rest,
    fromWire: remote => ({ ...remote, balance: 0 }),
  },
  accountGroups: {
    get: () => useAccountsStore.getState().groups,
    set: items => useAccountsStore.getState().replaceFromSync({ groups: items }),
    toWire: plain,
    fromWire: plain,
  },
  categories: {
    get: () => useCategoriesStore.getState().customCategories,
    set: items => useCategoriesStore.getState().replaceFromSync(items),
    toWire: plain,
    fromWire: plain,
  },
  budgets: {
    get: () => useBudgetsStore.getState().budgets,
    set: items => useBudgetsStore.getState().replaceFromSync(items),
    toWire: plain,
    fromWire: plain,
  },
};
// Transactions first: account balances are computed from them.
const LIST_ORDER: SyncCollection[] = ['transactions', 'accounts', 'accountGroups', 'categories', 'budgets'];

function collectLocal(since: number): Changes {
  const changes: Changes = {};
  const tombstones = getTombstones();
  for (const name of LIST_ORDER) {
    const c = LIST_COLLECTIONS[name];
    const out: WireRecord[] = [];
    for (const item of c.get()) {
      // Built-in defaults that were never edited have no updatedAt and are not sent.
      // A partner's operation was changed before it got here, perhaps before the last push.
      if (item.updatedAt && Math.max(item.updatedAt, item.receivedAt ?? 0) >= since) {
        out.push({ id: item.id, updatedAt: item.updatedAt, data: c.toWire(item) });
      }
    }
    for (const [id, at] of Object.entries(tombstones[name] ?? {})) {
      if (at >= since) out.push({ id, updatedAt: at, deleted: true });
    }
    changes[name] = out;
  }

  changes.notes = Object.entries(useNotesStore.getState().notes)
    .filter(([, n]) => n.updatedAt && n.updatedAt >= since)
    .map(([month, n]) => ({ id: month, updatedAt: n.updatedAt, data: { text: n.text } }));

  const { settings, fieldUpdatedAt } = useSettingsStore.getState();
  changes.settings = (Object.keys(fieldUpdatedAt) as (keyof AppSettings)[])
    .filter(key => !LOCAL_SETTINGS.includes(key) && (fieldUpdatedAt[key] ?? 0) >= since && fieldUpdatedAt[key])
    .map(key => ({ id: key, updatedAt: fieldUpdatedAt[key]!, data: settings[key] ?? null }));

  return changes;
}

let applying = false;

function applyRemote(changes: Changes) {
  applying = true;
  try {
    const tombstones = getTombstones();
    for (const name of LIST_ORDER) {
      const records = changes[name];
      if (!records?.length) continue;
      const c = LIST_COLLECTIONS[name];
      const deadLocally = tombstones[name] ?? {};
      const next = [...c.get()];
      const index = new Map<string, number>(next.map((item, i) => [item.id, i]));
      const removed = new Set<string>();
      const deadAt = new Map<number, string[]>();
      let changed = false;
      for (const r of records) {
        const i = index.get(r.id);
        const local = i === undefined ? undefined : next[i];
        const localAt = local?.updatedAt ?? 0;
        if (r.deleted) {
          if (local && localAt <= r.updatedAt) {
            removed.add(r.id);
            deadAt.set(r.updatedAt, [...(deadAt.get(r.updatedAt) ?? []), r.id]);
            changed = true;
          }
          continue;
        }
        if ((deadLocally[r.id] ?? 0) >= r.updatedAt) continue; // deleted here later; our deletion will win
        if (local && localAt >= r.updatedAt) continue;
        const item = c.fromWire({ ...r.data, id: r.id, updatedAt: r.updatedAt }, local);
        if (i === undefined) {
          index.set(r.id, next.length);
          next.push(item);
        } else next[i] = item;
        removed.delete(r.id);
        changed = true;
      }
      // The shared accounts' cloud learns of deletions from these marks.
      for (const [at, ids] of deadAt) addTombstones(name, ids, at);
      if (changed) c.set(removed.size ? next.filter(item => !removed.has(item.id)) : next);
    }

    if (changes.notes?.length) {
      const notes = { ...useNotesStore.getState().notes };
      let changed = false;
      for (const r of changes.notes) {
        if (r.deleted || r.updatedAt <= (notes[r.id]?.updatedAt ?? 0)) continue;
        notes[r.id] = { text: String(r.data?.text ?? ''), updatedAt: r.updatedAt };
        changed = true;
      }
      if (changed) useNotesStore.getState().replaceFromSync(notes);
    }

    if (changes.settings?.length) {
      const state = useSettingsStore.getState();
      const settings: any = { ...state.settings };
      const fieldUpdatedAt: any = { ...state.fieldUpdatedAt };
      let changed = false;
      for (const r of changes.settings) {
        const key = r.id as keyof AppSettings;
        if (r.deleted || LOCAL_SETTINGS.includes(key)) continue;
        if (r.updatedAt <= (fieldUpdatedAt[key] ?? 0)) continue;
        settings[key] = r.data ?? undefined;
        fieldUpdatedAt[key] = r.updatedAt;
        changed = true;
      }
      if (changed) useSettingsStore.getState().replaceFromSync(settings, fieldUpdatedAt);
    }
  } finally {
    applying = false;
  }
}

// ---------- network ----------

class SyncError extends Error {}

async function request(url: string, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function findServer(pair: PairInfo, lastUrl: string | null): Promise<string> {
  if (isDesktopApp) return desktop!.serverUrl!;
  const candidates = [...new Set([lastUrl, ...pair.hosts.map(h => `http://${h}:${pair.port}`)].filter(Boolean))] as string[];
  for (const url of candidates) {
    try {
      const res = await request(`${url}/api/ping`, {}, PING_TIMEOUT_MS);
      const info = await res.json();
      if (info?.app === 'money-manager' && info.serverId === pair.serverId) return url;
    } catch {}
  }
  throw new SyncError(tr('Компьютер недоступен. Откройте MoneyDaily на компьютере и проверьте, что телефон в той же сети Wi-Fi.'));
}

// The desktop window reads its key from its own server; the key may have been reset since last time.
async function desktopPair(): Promise<PairInfo> {
  const res = await request(`${desktop!.serverUrl}/api/pairing`, {}, PING_TIMEOUT_MS);
  if (!res.ok) throw new SyncError(tr('Сервер синхронизации ответил {status}', { status: res.status }));
  const info = await res.json();
  return { serverId: info.serverId, hosts: info.hosts ?? [], port: info.port, token: info.token };
}

async function runSync() {
  let s = useSyncStore.getState();
  if (!s.pair && !isDesktopApp) return;
  useSyncStore.setState({ status: 'syncing' });
  try {
    if (isDesktopApp) {
      const pair = await desktopPair();
      // A different server (reinstalled desktop app) means starting over.
      if (s.pair?.serverId !== pair.serverId) save({ ...EMPTY, pair });
      else save({ pair });
      s = useSyncStore.getState();
    }
    const pair = s.pair!;
    if (!isDesktopApp && pair.v !== 2) {
      throw new SyncError(tr('Связь с компьютером теперь зашифрована. Обновите MoneyDaily на компьютере и отсканируйте QR-код заново.'));
    }
    const url = await findServer(pair, s.activeUrl);
    const mark = stamp();
    const payload = { serverId: pair.serverId, since: s.since, changes: collectLocal(s.lastPush) };
    // The window on the computer talks to its own server without leaving the computer.
    const box = isDesktopApp ? null : await sealRequest(pair.token, payload);
    const res = await request(`${url}${box ? '/api/sync2' : '/api/sync'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(box ? {} : { Authorization: `Bearer ${pair.token}` }) },
      body: JSON.stringify(box ? { d: box.sealed } : payload),
    }, REQUEST_TIMEOUT_MS);
    if (res.status === 404) throw new SyncError(tr('Связь с компьютером теперь зашифрована. Обновите MoneyDaily на компьютере и отсканируйте QR-код заново.'));
    if (res.status === 401) throw new SyncError(tr('Ключ доступа изменился. Отсканируйте QR-код на компьютере заново.'));
    if (!res.ok) throw new SyncError(tr('Сервер ответил ошибкой {status}', { status: res.status }));
    let body = await res.json();
    if (box) {
      // An answer that does not open was not made by our computer.
      try { body = await box.open(String(body.d)); } catch {
        throw new SyncError(tr('Ответ компьютера не прошёл проверку. Отсканируйте QR-код заново.'));
      }
    }
    if (body.serverId !== pair.serverId) throw new SyncError(tr('Это другой компьютер. Отсканируйте QR-код заново.'));
    applyRemote(body.changes ?? {});
    // The server lost data it had acknowledged (its file was replaced): send everything again.
    const serverWentBack = Number(body.revision) < s.since;
    save({ since: Number(body.revision) || 0, lastPush: serverWentBack ? 0 : mark, lastSyncAt: Date.now(), activeUrl: url });
    useSyncStore.setState({ status: 'ok', error: null });
    if (serverWentBack) requestSync();
  } catch (e: any) {
    const message = e instanceof SyncError
      ? e.message
      : e?.name === 'AbortError'
        ? tr('Компьютер не ответил вовремя.')
        : tr('Ошибка синхронизации: {v0}', { v0: e?.message ?? e });
    useSyncStore.setState({ status: 'error', error: message });
  }
}

let running: Promise<void> | null = null;
let queued = false;

export function syncNow(): Promise<void> {
  if (running) {
    queued = true;
    return running;
  }
  running = runSync().finally(() => {
    running = null;
    if (queued) {
      queued = false;
      syncNow();
    }
  });
  return running;
}

let changeTimer: ReturnType<typeof setTimeout> | null = null;

function requestSync() {
  if (changeTimer) clearTimeout(changeTimer);
  changeTimer = setTimeout(() => {
    changeTimer = null;
    syncNow();
  }, AFTER_CHANGE_DELAY_MS);
}

// ---------- pairing ----------

/** The QR code of a computer program from before encryption. */
export function isOldPairCode(text: string): boolean {
  try { return JSON.parse(text)?.t === 'mm-sync'; } catch { return false; }
}

export function parsePairCode(text: string): PairInfo | null {
  try {
    const o = JSON.parse(text);
    if (o?.t !== 'mm-sync2' || typeof o.k !== 'string' || typeof o.id !== 'string' || !Array.isArray(o.h) || !Number(o.p)) {
      return null;
    }
    return { serverId: o.id, hosts: o.h.map(String), port: Number(o.p), token: o.k, v: 2 };
  } catch {
    return null;
  }
}

// Everything on this device is sent on the first sync, so both sides end up with the union.
export async function pairWith(pair: PairInfo) {
  save({ ...EMPTY, pair });
  await syncNow();
}

export function unpair() {
  save({ ...EMPTY });
  useSyncStore.setState({ status: 'off', error: null });
}

// ---------- lifecycle ----------

let started = false;

export async function startSync() {
  if (started) return;
  started = true;
  try {
    const raw = await AsyncStorage.getItem(SYNC_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      useSyncStore.setState({ ...EMPTY, ...saved, ...(saved.resentV ? {} : { lastPush: 0 }) });
    }
  } catch {}
  watch();
  if (useSyncStore.getState().pair || isDesktopApp) syncNow();
}

function watch() {
  const onLocalChange = () => {
    if (applying) return;
    if (!useSyncStore.getState().pair && !isDesktopApp) return;
    requestSync();
  };
  useTransactionsStore.subscribe((s, p) => { if (s.transactions !== p.transactions) onLocalChange(); });
  useAccountsStore.subscribe((s, p) => {
    // Balance recalculation after a transaction change is not an edit of its own.
    if (s.groups !== p.groups || s.accounts.some((a, i) => a.updatedAt !== p.accounts[i]?.updatedAt) || s.accounts.length !== p.accounts.length) onLocalChange();
  });
  useBudgetsStore.subscribe((s, p) => { if (s.budgets !== p.budgets) onLocalChange(); });
  useCategoriesStore.subscribe((s, p) => { if (s.customCategories !== p.customCategories) onLocalChange(); });
  useNotesStore.subscribe((s, p) => { if (s.notes !== p.notes) onLocalChange(); });
  useSettingsStore.subscribe((s, p) => { if (s.fieldUpdatedAt !== p.fieldUpdatedAt) onLocalChange(); });

  let appState: string | null | undefined = AppState.currentState;
  AppState.addEventListener('change', next => {
    const configured = !!useSyncStore.getState().pair || isDesktopApp;
    if (configured && next === 'active' && appState !== 'active') syncNow();
    // Leaving the app: send pending edits now rather than after the delay.
    if (configured && next !== 'active' && changeTimer) {
      clearTimeout(changeTimer);
      changeTimer = null;
      syncNow();
    }
    appState = next;
  });

  setInterval(() => {
    const configured = !!useSyncStore.getState().pair || isDesktopApp;
    if (configured && AppState.currentState === 'active') syncNow();
  }, POLL_INTERVAL_MS);
}
