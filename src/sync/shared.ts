// Shared accounts: an account several people keep together. Only shared accounts and their operations
// go to the cloud (Firebase Firestore); everything else stays on the phone.
//
//   sharedAccounts/{sid}            the account: owner, members (uids), people (uid → email, name),
//                                   invites (emails), account fields, accountUpdatedAt,
//                                   names (the owner's names for people, by e-mail key), showAuthors
//   sharedAccounts/{sid}/ops/{txId} its operations; serverAt is set by the server on every write
//
// Sign-in: Google (the same as for Drive) → Firebase Auth over REST (signInWithIdp), kept with its
// refresh token. Data: Firestore REST — the app polls while it is open (on start, on return, every
// 30 s and a few seconds after a change), so there is no extra native code.
//
// Account ids inside the cloud: a shared account is «@<sid>» (each phone maps it to its own local
// account); any other account is «ext_<author uid>_<id>», so a partner's private account never
// matches one of ours. The server rules are in firebase/firestore.rules.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { Account, Category, Transaction } from '../types';
import { useAccountsStore } from '../store/useAccountsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { addTombstones, getTombstones } from '../store/syncMeta';
import { getCategoryById } from '../data/categories';
import { googleSignIn, googleErrorText } from '../utils/google';
import { useSettingsStore } from '../store/useSettingsStore';
import { tr } from '../i18n';

const FIREBASE = require('../../app.json').expo.extra?.firebase ?? {};
export const sharedSupported = Platform.OS === 'android';
export const sharedConfigured = sharedSupported && !!FIREBASE.apiKey && !!FIREBASE.projectId && !!FIREBASE.webClientId;

const KEY = '@shared_v1';
const DB = `projects/${FIREBASE.projectId}/databases/(default)/documents`;
const API = `https://firestore.googleapis.com/v1/${DB}`;
const POLL_MS = 30_000;
const CHANGE_DELAY_MS = 2_500;

export type SharedState = 'synced' | 'syncing' | 'offline' | 'error';

export interface SharedPerson { email: string; name?: string }
export interface SharedDoc {
  id: string;
  name: string;
  ownerUid: string;
  ownerEmail: string;
  members: string[];
  people: Record<string, SharedPerson>;
  invites: string[];
  account: Partial<Account>;
  accountUpdatedAt: number;
  /** Names the owner gave people (key: nameKey(email)). */
  names: Record<string, string>;
  /** Operations show who added them (the owner can turn it off). */
  showAuthors: boolean;
}

interface User { uid: string; email: string; name?: string }

interface Persisted {
  refreshToken?: string;
  user?: User;
  /** Operations sent to (or received from) the cloud: their updatedAt and the shared accounts they are in. */
  pushed: Record<string, { u: number; s: string[]; d?: 1 }>;
  /** Per shared account: the latest serverAt already received. */
  cursor: Record<string, string>;
  /** 1: operations were fetched again once to learn who added them. */
  authorsV?: number;
  /** 1: operations were fetched again once for their currency and the amount a transfer delivers. */
  moneyV?: number;
}

interface Store {
  user: User | null;
  docs: SharedDoc[];
  invites: SharedDoc[];
  state: SharedState | null;
  error: string | null;
  syncedAt: number | null;
  busy: boolean;
}

export const useSharedStore = create<Store>(() => ({
  user: null, docs: [], invites: [], state: null, error: null, syncedAt: null, busy: false,
}));

let P: Persisted = { pushed: {}, cursor: {} };
let token: { value: string; exp: number } | null = null;
const save = () => AsyncStorage.setItem(KEY, JSON.stringify(P)).catch(() => {});

// ── Firestore values ──────────────────────────────────────────────────────────────────────────

function enc(v: any): any {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: encFields(v) } };
}
function encFields(o: Record<string, any>) {
  const f: Record<string, any> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) f[k] = enc(v);
  return f;
}
function dec(v: any): any {
  if (!v) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(dec);
  if ('mapValue' in v) return decFields(v.mapValue.fields ?? {});
  return undefined;
}
function decFields(f: Record<string, any>) {
  const o: Record<string, any> = {};
  for (const [k, v] of Object.entries(f)) o[k] = dec(v);
  return o;
}

// ── Auth ──────────────────────────────────────────────────────────────────────────────────────

class NetError extends Error {}

async function call(url: string, init: RequestInit): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new NetError(tr('Нет связи. Проверьте интернет.'));
  }
  const text = await res.text();
  let body: any = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    // An error page instead of an answer (a proxy, a Wi-Fi sign-in page): treat it as no connection.
    if (res.ok) throw new NetError(tr('Нет связи. Проверьте интернет.'));
  }
  if (!res.ok) {
    const msg = body?.error?.message ?? body?.[0]?.error?.message ?? `${res.status}`;
    const err: any = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return body;
}

async function idToken(): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.value;
  if (!P.refreshToken) throw new Error(tr('Войдите через Google'));
  const r = await call(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(P.refreshToken)}`,
  });
  P.refreshToken = r.refresh_token;
  token = { value: r.id_token, exp: Date.now() + Number(r.expires_in ?? 3600) * 1000 };
  save();
  return token.value;
}

export async function signInShared(): Promise<boolean> {
  const g = await googleSignIn();
  if (!g) return false;
  if (!g.idToken) throw new Error(tr('Вход через Google ещё не настроен для этой версии приложения (нужен ключ в Google Cloud).'));
  const r = await call(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${FIREBASE.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      postBody: `id_token=${g.idToken}&providerId=google.com`, requestUri: 'http://localhost',
      returnSecureToken: true, returnIdpCredential: true,
    }),
  });
  const user: User = { uid: r.localId, email: String(r.email ?? g.email).toLowerCase(), name: r.displayName ?? g.name ?? undefined };
  // Another person on this phone: what was sent before belongs to the previous account.
  if (P.user && P.user.uid !== user.uid) P = { pushed: {}, cursor: {} };
  P.refreshToken = r.refreshToken;
  P.user = user;
  token = { value: r.idToken, exp: Date.now() + Number(r.expiresIn ?? 3600) * 1000 };
  await save();
  useSharedStore.setState({ user, error: null });
  await syncShared();
  return true;
}

export async function signOutShared() {
  P = { pushed: P.pushed, cursor: P.cursor };
  token = null;
  await save();
  useSharedStore.setState({ user: null, docs: [], invites: [], state: null, error: null });
}

// ── Firestore requests ────────────────────────────────────────────────────────────────────────

async function headers() {
  return { Authorization: `Bearer ${await idToken()}`, 'Content-Type': 'application/json' };
}

async function runQuery(parent: string, structuredQuery: any): Promise<{ id: string; path: string; data: any }[]> {
  const rows = await call(`https://firestore.googleapis.com/v1/${parent}:runQuery`, {
    method: 'POST', headers: await headers(), body: JSON.stringify({ structuredQuery }),
  });
  return (rows ?? []).filter((r: any) => r.document).map((r: any) => ({
    id: r.document.name.split('/').pop(), path: r.document.name, data: decFields(r.document.fields ?? {}),
  }));
}

const arrayContains = (field: string, value: string) => ({
  fieldFilter: { field: { fieldPath: field }, op: 'ARRAY_CONTAINS', value: { stringValue: value } },
});

async function commit(writes: any[]) {
  for (let i = 0; i < writes.length; i += 400) {
    await call(`${API}:commit`, { method: 'POST', headers: await headers(), body: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
  }
}

/**
 * Operations one group at a time; when the server refuses a group, it is split until the refused
 * operation is found. That one is left out, so a single refusal doesn't stop everyone's sync.
 */
async function commitOps(groups: { id: string; writes: any[] }[]): Promise<void> {
  for (let i = 0; i < groups.length; i += 150) {
    const part = groups.slice(i, i + 150);
    try {
      await commit(part.flatMap(g => g.writes));
    } catch (e: any) {
      if (e?.status !== 403 || part.length === 0) throw e;
      if (part.length === 1) { console.warn('[shared] refused', part[0].id); continue; }
      const half = Math.ceil(part.length / 2);
      await commitOps(part.slice(0, half));
      await commitOps(part.slice(half));
    }
  }
}

const docName = (path: string) => `${DB}/${path}`;
const serverAt = { fieldPath: 'serverAt', setToServerValue: 'REQUEST_TIME' };

function toDoc(id: string, d: any): SharedDoc {
  return {
    id, name: d.name ?? '', ownerUid: d.ownerUid, ownerEmail: d.ownerEmail ?? '', members: d.members ?? [],
    people: d.people ?? {}, invites: d.invites ?? [], account: d.account ?? {}, accountUpdatedAt: d.accountUpdatedAt ?? 0,
    names: d.names ?? {}, showAuthors: d.showAuthors !== false,
  };
}

// ── Mapping between this phone and the cloud ──────────────────────────────────────────────────

/** Local account id → shared account id, for the shared accounts this user is still in. */
function sharedMap(docs: SharedDoc[]) {
  const live = new Set(docs.map(d => d.id));
  const m = new Map<string, string>();
  for (const a of useAccountsStore.getState().accounts) if (a.shared && live.has(a.shared.id)) m.set(a.id, a.shared.id);
  return m;
}

function toCloudId(id: string | undefined, map: Map<string, string>, uid: string) {
  if (!id) return undefined;
  const sid = map.get(id);
  if (sid) return `@${sid}`;
  return id.startsWith('ext_') ? id : `ext_${uid}_${id}`;
}

function toLocalId(id: string | undefined, uid: string) {
  if (!id) return undefined;
  if (id.startsWith('@')) {
    const sid = id.slice(1);
    return useAccountsStore.getState().accounts.find(a => a.shared?.id === sid)?.id ?? id;
  }
  const own = `ext_${uid}_`;
  return id.startsWith(own) ? id.slice(own.length) : id;
}

/** Personal parts of an operation that are not shared: photos, favorites and the repeat schedule. */
const PERSONAL = ['photoUri', 'isFavorite', 'recurring', 'recurringNext', 'receivedAt'] as const;

function catInfo(id: string): Category | undefined {
  const c = getCategoryById(id);
  return c ? { id: c.id, name: c.name, type: c.type, icon: c.icon, color: c.color, parentId: c.parentId } : undefined;
}

const accountCurrency = (id: string | undefined) =>
  useAccountsStore.getState().accounts.find(a => a.id === id)?.currency || useSettingsStore.getState().settings.currency;

/** The money fields of a received operation as this phone keeps them (a currency equal to the main one is left out). */
function moneyFields(op: any, d: SharedDoc): Pick<Transaction, 'currency' | 'toAmount' | 'origAmount' | 'origCurrency'> {
  const main = useSettingsStore.getState().settings.currency;
  // Older versions left the currency out when it was the author's main one: it is the shared account's then.
  const currency = String(op.currency ?? d.account.currency ?? main);
  return {
    currency: currency !== main ? currency : undefined,
    toAmount: op.toAmount == null ? undefined : Number(op.toAmount),
    origAmount: op.origAmount == null ? undefined : Number(op.origAmount),
    origCurrency: op.origCurrency ?? undefined,
  };
}

function toOp(t: Transaction, map: Map<string, string>, user: User) {
  const o: any = { ...t };
  for (const k of PERSONAL) delete o[k];
  o.accountId = toCloudId(t.accountId, map, user.uid);
  o.toAccountId = toCloudId(t.toAccountId, map, user.uid);
  // Always said in full: the others may have another main currency.
  o.currency = t.currency ?? accountCurrency(t.accountId);
  const cat = catInfo(t.categoryId);
  o.cat = cat;
  o.parentCat = cat?.parentId ? catInfo(cat.parentId) : undefined;
  // authorUid / authorName: the last one who wrote it; creatorUid: who added it.
  o.creatorUid = t.authorUid ?? user.uid;
  o.authorUid = user.uid;
  o.authorName = user.name ?? user.email;
  o.deleted = false;
  return o;
}

/** A partner's own category we don't have: add it, so the operation shows its real category. */
function ensureCategories(ops: any[]) {
  const add: Category[] = [];
  const have = (id: string) => !!getCategoryById(id) || add.some(c => c.id === id);
  for (const op of ops) {
    for (const c of [op.parentCat, op.cat]) {
      if (c?.id && !have(c.id)) add.push({ ...c, isCustom: true, updatedAt: Date.now() });
    }
  }
  if (add.length) {
    const cur = useCategoriesStore.getState().customCategories;
    useCategoriesStore.getState().replaceFromSync([...cur, ...add]);
  }
}

// ── Sync ──────────────────────────────────────────────────────────────────────────────────────

let running: Promise<void> | null = null;
let again = false;
let applying = false;

/** One round: accounts and invitations, then operations both ways. Safe to call often. */
export function syncShared(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do { again = false; await syncOnce(); } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function syncOnce() {
  const user = P.user;
  if (!sharedConfigured || !user || !P.refreshToken) return;
  const hasShared = useAccountsStore.getState().accounts.some(a => a.shared);
  useSharedStore.setState({ busy: true, ...(hasShared ? { state: 'syncing' as const } : {}) });
  try {
    const [mine, invited] = await Promise.all([
      runQuery(DB, { from: [{ collectionId: 'sharedAccounts' }], where: arrayContains('members', user.uid) }),
      runQuery(DB, { from: [{ collectionId: 'sharedAccounts' }], where: arrayContains('invites', user.email) }),
    ]);
    const docs = mine.map(r => toDoc(r.id, r.data));
    useSharedStore.setState({ docs, invites: invited.map(r => toDoc(r.id, r.data)).filter(d => !d.members.includes(user.uid)) });

    applying = true;
    try {
      await reconcileAccounts(docs, user);
    } finally {
      applying = false;
    }
    const map = sharedMap(docs);
    if (map.size) {
      await pull(docs, user);
      await push(map, user, docs);
    }
    useSharedStore.setState({ state: map.size ? 'synced' : null, error: null, syncedAt: Date.now() });
  } catch (e: any) {
    const offline = e instanceof NetError;
    if (e?.status === 400 && /TOKEN|INVALID_REFRESH/i.test(String(e?.message))) {
      // The sign-in is no longer valid: ask to sign in again.
      P.refreshToken = undefined;
      token = null;
      save();
      useSharedStore.setState({ user: null });
    }
    useSharedStore.setState({ state: offline ? 'offline' : 'error', error: offline ? null : String(e?.message ?? e) });
  } finally {
    useSharedStore.setState({ busy: false });
  }
}

/** Local accounts follow the cloud: new shared accounts appear, removed ones become ordinary again. */
async function reconcileAccounts(docs: SharedDoc[], user: User) {
  const store = useAccountsStore.getState();
  const byId = new Map(docs.map(d => [d.id, d]));
  const writes: any[] = [];
  for (const a of store.accounts) {
    if (!a.shared) continue;
    const d = byId.get(a.shared.id);
    if (!d) {
      // Sharing stopped, or this person left or was removed: the account stays here as an ordinary one.
      store.update(a.id, { shared: undefined });
      delete P.cursor[a.shared.id];
      continue;
    }
    if (d.ownerUid === user.uid) {
      // The owner's changes to the account itself go to the others.
      if ((a.updatedAt ?? 0) > d.accountUpdatedAt) {
        writes.push({
          update: { name: docName(`sharedAccounts/${d.id}`), fields: encFields({ name: a.name, account: accountFields(a), accountUpdatedAt: a.updatedAt }) },
          updateMask: { fieldPaths: ['name', 'account', 'accountUpdatedAt'] },
        });
      }
    } else if (d.accountUpdatedAt > (a.updatedAt ?? 0)) {
      const { id: _ownerId, ...fields } = d.account as any;
      useAccountsStore.getState().update(a.id, fields);
    }
  }
  // Shared accounts this phone doesn't have yet (just joined, or a new phone).
  const created: Account[] = [];
  for (const d of docs) {
    const now = useAccountsStore.getState().accounts;
    if (now.some(a => a.shared?.id === d.id)) continue;
    const acc = newLocalAccount(d, user);
    // The owner on a new phone after restoring a backup: the account is already here.
    const same = now.find(a => a.id === acc.id);
    if (same) useAccountsStore.getState().update(same.id, { shared: acc.shared });
    else created.push(acc);
  }
  if (created.length) useAccountsStore.getState().addImported(created);
  if (writes.length) await commit(writes);
  save();
}

function accountFields(a: Account) {
  return {
    name: a.name, type: a.type, assetType: a.assetType, openingBalance: a.openingBalance, currency: a.currency,
    color: a.color, icon: a.icon, includeInTotal: a.includeInTotal,
  };
}

function newLocalAccount(d: SharedDoc, user: User): Account {
  const liability = d.account.assetType === 'liability';
  return {
    id: d.ownerUid === user.uid && d.account.id ? String(d.account.id) : `sh_${d.id}`,
    name: d.name || String(d.account.name ?? ''), type: (d.account.type as any) ?? 'card',
    groupId: liability ? 'g_loan' : 'g_bank', assetType: liability ? 'liability' : 'asset', balance: 0,
    openingBalance: Number(d.account.openingBalance ?? 0) || 0, currency: String(d.account.currency ?? 'KZT'),
    color: String(d.account.color ?? '#0A84FF'), icon: String(d.account.icon ?? 'group'), isDefault: false,
    includeInTotal: d.account.includeInTotal ?? true, note: '', sortOrder: useAccountsStore.getState().accounts.length,
    createdAt: new Date().toISOString(), updatedAt: d.accountUpdatedAt, shared: { id: d.id, role: d.ownerUid === user.uid ? 'owner' : 'member' },
  };
}

async function pull(docs: SharedDoc[], user: User) {
  const all: { sid: string; op: any }[] = [];
  for (const d of docs) {
    const since = P.cursor[d.id];
    // A minute of overlap: writes that finished around the last check are not missed.
    const from = since ? new Date(Date.parse(since) - 60_000).toISOString() : null;
    const rows = await runQuery(docName(`sharedAccounts/${d.id}`), {
      from: [{ collectionId: 'ops' }],
      ...(from ? { where: { fieldFilter: { field: { fieldPath: 'serverAt' }, op: 'GREATER_THAN', value: { timestampValue: from } } } } : {}),
      orderBy: [{ field: { fieldPath: 'serverAt' }, direction: 'ASCENDING' }],
    });
    for (const r of rows) {
      all.push({ sid: d.id, op: { ...r.data, id: r.id } });
      if (r.data.serverAt && (!P.cursor[d.id] || Date.parse(r.data.serverAt) > Date.parse(P.cursor[d.id]))) P.cursor[d.id] = r.data.serverAt;
    }
  }
  if (!all.length) return;

  const list = useTransactionsStore.getState().transactions;
  const local = new Map(list.map(t => [t.id, t]));
  const dead = getTombstones().transactions ?? {};
  const docById = new Map(docs.map(d => [d.id, d]));
  let changed = false;
  const removed: string[] = [];
  ensureCategories(all.map(x => x.op).filter(op => !op.deleted));

  for (const { sid, op } of all) {
    const u = Number(op.updatedAt ?? 0);
    const rec = P.pushed[op.id];
    const sids = Array.from(new Set([...(rec?.s ?? []), sid]));
    const cur = local.get(op.id);
    if (op.deleted) {
      if (cur && (cur.updatedAt ?? 0) <= u) { local.delete(op.id); removed.push(op.id); changed = true; }
      P.pushed[op.id] = { u, s: sids, d: 1 };
      continue;
    }
    const author = op.creatorUid ?? op.authorUid;
    if (cur && (cur.updatedAt ?? 0) >= u) {
      if (!rec) P.pushed[op.id] = { u: cur.updatedAt ?? 0, s: sids };
      // Known already: only learn who added it (operations received before this was kept).
      let known = cur;
      if (author && cur.authorUid !== author) known = { ...known, authorUid: author };
      // The same operation received by a version that dropped the currency and the delivered amount.
      // My own operations are only filled in where something is missing.
      const mine = (author ?? user.uid) === user.uid;
      const lacks = (op.toAmount != null && cur.toAmount == null) || (!!op.currency && !cur.currency);
      if ((cur.updatedAt ?? 0) === u && (!mine || lacks)) {
        const m = moneyFields(op, docById.get(sid)!);
        if (m.currency !== cur.currency || m.toAmount !== cur.toAmount || m.origAmount !== cur.origAmount || m.origCurrency !== cur.origCurrency) known = { ...known, ...m };
      }
      if (known !== cur) { local.set(op.id, known); changed = true; }
      continue;
    }
    if (!cur && (dead[op.id] ?? 0) > u) continue; // deleted here later: the deletion goes up on push
    const tx: Transaction = {
      ...(cur ?? { recurring: 'none' as const, tags: [] }),
      id: op.id, type: op.type, amount: Number(op.amount) || 0, categoryId: op.categoryId ?? op.cat?.id ?? 'other_expense',
      accountId: toLocalId(op.accountId, user.uid) ?? '', toAccountId: toLocalId(op.toAccountId ?? undefined, user.uid),
      note: op.note ?? '', detail: op.detail ?? '', date: op.date, tags: op.tags ?? [], createdAt: op.createdAt ?? new Date().toISOString(),
      isRefund: op.isRefund ?? undefined, refundOf: op.refundOf ?? undefined, person: op.person ?? undefined,
      autoFrom: op.autoFrom ?? undefined, authorUid: author ?? undefined, updatedAt: u, receivedAt: Date.now(),
      accountName: op.accountName ?? undefined, toAccountName: op.toAccountName ?? undefined,
      ...moneyFields(op, docById.get(sid)!),
    };
    if (!tx.toAccountId) delete tx.toAccountId;
    local.set(op.id, tx);
    P.pushed[op.id] = { u, s: sids };
    changed = true;
  }
  if (changed) {
    applying = true;
    try {
      // Keep the list's order; new operations go first.
      const known = new Set(list.map(t => t.id));
      const fresh = [...local.values()].filter(t => !known.has(t.id));
      const kept = list.filter(t => local.has(t.id)).map(t => local.get(t.id)!);
      if (removed.length) addTombstones('transactions', removed);
      useTransactionsStore.getState().replaceFromSync([...fresh, ...kept]);
    } finally {
      applying = false;
    }
  }
  save();
}

async function push(map: Map<string, string>, user: User, docs: SharedDoc[]) {
  const live = new Set(docs.map(d => d.id));
  const groups: { id: string; writes: any[] }[] = [];
  const done: [string, { u: number; s: string[]; d?: 1 }][] = [];
  const del = (id: string, sids: string[], u: number) => {
    const writes: any[] = [];
    groups.push({ id, writes });
    for (const s of sids) {
      if (!live.has(s)) continue;
      writes.push({
        update: { name: docName(`sharedAccounts/${s}/ops/${id}`), fields: encFields({ deleted: true, updatedAt: u, authorUid: user.uid }) },
        updateTransforms: [serverAt],
      });
    }
  };
  const txs = useTransactionsStore.getState().transactions;
  const present = new Set<string>();
  for (const t of txs) {
    present.add(t.id);
    const sids = Array.from(new Set([t.accountId, t.toAccountId].map(id => (id ? map.get(id) : undefined)).filter(Boolean))) as string[];
    const rec = P.pushed[t.id];
    const u = t.updatedAt ?? 0;
    // Moved off a shared account: it disappears from there.
    const gone = (rec?.s ?? []).filter(s => !sids.includes(s));
    if (!sids.length) {
      if (rec && !rec.d && gone.length) { del(t.id, gone, Date.now()); done.push([t.id, { u, s: rec.s, d: 1 }]); }
      continue;
    }
    if (rec && !rec.d && rec.u === u && !gone.length && sids.every(s => rec.s.includes(s))) continue;
    const op = toOp(t, map, user);
    const writes: any[] = [];
    groups.push({ id: t.id, writes });
    for (const s of sids) {
      // Put on this shared account by me just now: the server accepts only the writer as who added it.
      const creatorUid = rec?.s.includes(s) ? op.creatorUid : user.uid;
      writes.push({ update: { name: docName(`sharedAccounts/${s}/ops/${t.id}`), fields: encFields({ ...op, creatorUid }) }, updateTransforms: [serverAt] });
    }
    if (gone.length) del(t.id, gone, Date.now());
    done.push([t.id, { u, s: sids }]);
  }
  // Operations deleted here.
  const dead = getTombstones().transactions ?? {};
  for (const [id, at] of Object.entries(dead)) {
    const rec = P.pushed[id];
    if (!rec || rec.d || present.has(id) || at < rec.u) continue;
    del(id, rec.s, at);
    done.push([id, { u: at, s: rec.s, d: 1 }]);
  }
  const pending = groups.filter(g => g.writes.length);
  if (!pending.length) return;
  await commitOps(pending);
  for (const [id, rec] of done) P.pushed[id] = rec;
  save();
}

// ── Actions ───────────────────────────────────────────────────────────────────────────────────

function newSid() {
  return `sa_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Makes one of this phone's accounts shared: it goes to the cloud with all its operations. */
export async function shareAccount(accountId: string) {
  const user = P.user;
  if (!user) throw new Error(tr('Войдите через Google'));
  const a = useAccountsStore.getState().accounts.find(x => x.id === accountId);
  if (!a || a.shared) return;
  const sid = newSid();
  const at = Date.now();
  await commit([{
    update: {
      name: docName(`sharedAccounts/${sid}`),
      fields: encFields({
        name: a.name, ownerUid: user.uid, ownerEmail: user.email, members: [user.uid],
        people: { [user.uid]: { email: user.email, name: user.name ?? '' } }, invites: [],
        account: { ...accountFields(a), id: a.id }, accountUpdatedAt: at, createdAt: at,
      }),
    },
    currentDocument: { exists: false },
  }]);
  applying = true;
  try {
    useAccountsStore.getState().update(a.id, { shared: { id: sid, role: 'owner' } });
  } finally {
    applying = false;
  }
  await syncShared();
}

function updateDoc(sid: string, fields: Record<string, any>, transforms: any[] = [], mask?: string[]) {
  const name = docName(`sharedAccounts/${sid}`);
  // Only array changes: a transform write.
  if (mask && !mask.length) return commit([{ transform: { document: name, fieldTransforms: transforms }, currentDocument: { exists: true } }]);
  return commit([{
    update: { name, fields: encFields(fields) },
    updateMask: { fieldPaths: mask ?? Object.keys(fields) },
    ...(transforms.length ? { updateTransforms: transforms } : {}),
    currentDocument: { exists: true },
  }]);
}

const strings = (xs: string[]) => ({ values: xs.map(x => ({ stringValue: x })) });

/** Firestore map key for an e-mail (dots and @ are not allowed in a plain field path). */
export const nameKey = (email: string) => `e_${email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`;

/** The owner names a member or an invited person; an empty name removes it. */
export async function setSharedName(sid: string, email: string, name: string) {
  const key = nameKey(email);
  const n = name.trim().slice(0, 40);
  await updateDoc(sid, n ? { names: { [key]: n } } : {}, [], [`names.${key}`]);
  await syncShared();
}

/** The owner turns «who added the operation» on or off for everyone. */
export async function setShowAuthors(sid: string, on: boolean) {
  await updateDoc(sid, { showAuthors: on }, [], ['showAuthors']);
  await syncShared();
}

/** How a person is shown: the owner's name for them, else their Google name, else the e-mail. */
export function personName(d: SharedDoc, uid: string) {
  const p = d.people[uid];
  if (!p) return '';
  return d.names[nameKey(p.email)] || p.name || p.email;
}

/** The shared account of a local one, if it shows who added operations. */
export function authorsDoc(accountId: string | undefined): SharedDoc | null {
  if (!accountId) return null;
  const sid = useAccountsStore.getState().accounts.find(a => a.id === accountId)?.shared?.id;
  const d = sid ? useSharedStore.getState().docs.find(x => x.id === sid) : undefined;
  return d && d.showAuthors ? d : null;
}

/** Who added an operation on a shared account (null when not shown). Operations without a mark were added here. */
export function operationAuthor(t: Transaction): string | null {
  const d = authorsDoc(t.accountId) ?? authorsDoc(t.toAccountId);
  const me = P.user?.uid;
  if (!d || !me) return null;
  const uid = t.authorUid ?? me;
  return personName(d, uid) || (uid === me ? (P.user?.name || P.user?.email || '') : tr('Бывший участник'));
}

export const myUid = () => P.user?.uid ?? null;

export async function inviteToShared(sid: string, email: string) {
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error(tr('Введите адрес почты Google'));
  await updateDoc(sid, {}, [{ fieldPath: 'invites', appendMissingElements: strings([e]) }], []);
  await syncShared();
}

export async function cancelInvite(sid: string, email: string) {
  await updateDoc(sid, {}, [{ fieldPath: 'invites', removeAllFromArray: strings([email]) }], []);
  await syncShared();
}

export async function removeMember(sid: string, uid: string) {
  await updateDoc(sid, {}, [{ fieldPath: 'members', removeAllFromArray: strings([uid]) }], [`people.${uid}`]);
  await syncShared();
}

export async function acceptInvite(sid: string) {
  const user = P.user;
  if (!user) return;
  await updateDoc(sid, { people: { [user.uid]: { email: user.email, name: user.name ?? '' } } }, [
    { fieldPath: 'members', appendMissingElements: strings([user.uid]) },
    { fieldPath: 'invites', removeAllFromArray: strings([user.email]) },
  ], [`people.${user.uid}`]);
  delete P.cursor[sid];
  await syncShared();
}

export async function declineInvite(sid: string) {
  const user = P.user;
  if (!user) return;
  await updateDoc(sid, {}, [{ fieldPath: 'invites', removeAllFromArray: strings([user.email]) }], []);
  useSharedStore.setState(s => ({ invites: s.invites.filter(d => d.id !== sid) }));
}

/** A member leaves: the account and its operations stay on this phone as an ordinary account. */
export async function leaveShared(sid: string) {
  const user = P.user;
  if (!user) return;
  await updateDoc(sid, {}, [{ fieldPath: 'members', removeAllFromArray: strings([user.uid]) }], [`people.${user.uid}`]);
  await syncShared();
}

/** The owner stops sharing: the cloud copy is deleted; everyone keeps what they have as an ordinary account. */
export async function stopSharing(sid: string) {
  const ops = await runQuery(docName(`sharedAccounts/${sid}`), { from: [{ collectionId: 'ops' }], select: { fields: [{ fieldPath: 'updatedAt' }] } });
  await commit([...ops.map(o => ({ delete: o.path })), { delete: docName(`sharedAccounts/${sid}`) }]);
  await syncShared();
}

// ── Start ─────────────────────────────────────────────────────────────────────────────────────

let timer: ReturnType<typeof setTimeout> | null = null;
function soon() {
  if (applying || !P.user || !useAccountsStore.getState().accounts.some(a => a.shared)) return;
  if (timer) clearTimeout(timer);
  useSharedStore.setState({ state: 'syncing' });
  timer = setTimeout(() => { timer = null; syncShared(); }, CHANGE_DELAY_MS);
}

/** The app is about to close: send what waits for the delay now. */
export function flushShared() {
  if (!timer) return;
  clearTimeout(timer);
  timer = null;
  syncShared();
}

export async function startShared() {
  if (!sharedSupported) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) P = { pushed: {}, cursor: {}, ...JSON.parse(raw) };
  } catch {
    return; // not read: starting from nothing would overwrite the sign-in
  }
  // Once: fetch all operations again to learn who added the ones received earlier.
  if (!P.authorsV) { P.cursor = {}; P.authorsV = 1; save(); }
  // Once more for the currency and the delivered amount, which earlier versions dropped.
  if (!P.moneyV) { P.cursor = {}; P.moneyV = 1; save(); }
  if (P.user && P.refreshToken) useSharedStore.setState({ user: P.user });
  if (!sharedConfigured) return;
  syncShared();
  useTransactionsStore.subscribe((s, p) => { if (s.transactions !== p.transactions) soon(); });
  useAccountsStore.subscribe((s, p) => { if (s.accounts !== p.accounts) soon(); });
  AppState.addEventListener('change', st => { if (st === 'active') syncShared(); });
  setInterval(() => { if (AppState.currentState === 'active' && P.user) syncShared(); }, POLL_MS);
}

export { googleErrorText as sharedErrorText };
