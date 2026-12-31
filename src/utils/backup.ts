// Backups of everything the user entered: a JSON file per copy.
// On the phone copies are made automatically (how often and how many to keep is the user's
// choice) into the app's own folder, and, if the user picked one, also into a folder of their
// choice (on Android that can be a Google Drive or downloads folder). Restoring replaces the
// data on this device and is sent on to the desktop by the next sync.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { format } from 'date-fns';
import { AppSettings, BackupSettings } from '../types';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { useNotesStore } from '../store/useNotesStore';
import { useSettingsStore, LOCAL_SETTINGS } from '../store/useSettingsStore';
import { useCategoryMemoryStore } from '../store/useCategoryMemoryStore';
import { tr } from '../i18n';
import { addTombstones, stamp, SyncCollection } from '../store/syncMeta';

export const BACKUP_FORMAT = 'moneycontrol-backup';
const LAST_AUTO_KEY = '@backup_last_auto_v1';
const PREFIX = 'moneycontrol_';

export const DEFAULT_BACKUP: BackupSettings = { enabled: true, frequency: 'daily', keep: 7 };
export const FREQUENCY_LABEL: Record<BackupSettings['frequency'], string> = {
  daily: 'Каждый день', weekly: 'Раз в неделю', monthly: 'Раз в месяц',
};
const FREQUENCY_MS: Record<BackupSettings['frequency'], number> = {
  daily: 20 * 3600_000, weekly: 7 * 86400_000 - 4 * 3600_000, monthly: 30 * 86400_000 - 4 * 3600_000,
};

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: 1;
  createdAt: string;
  counts: { transactions: number; accounts: number };
  data: {
    transactions: any[];
    accounts: any[];
    accountGroups: any[];
    categories: any[];
    budgets: any[];
    notes: Record<string, any>;
    settings: Partial<AppSettings>;
    categoryMemory?: Record<string, any>;
  };
}

export interface BackupEntry {
  name: string;
  uri: string;
  date: Date;
  size: number;
  auto: boolean;
}

/** Status for the settings screen. */
export const useBackupStatus = create<{
  lastAt: number | null; folderError: string | null;
  driveAt: number | null; driveError: string | null; driveBusy: boolean;
}>(() => ({
  lastAt: null, folderError: null, driveAt: null, driveError: null, driveBusy: false,
}));

export function backupSettings(): BackupSettings {
  return useSettingsStore.getState().settings.backup ?? DEFAULT_BACKUP;
}

export function buildBackup(): BackupFile {
  const tx = useTransactionsStore.getState().transactions;
  const { accounts, groups } = useAccountsStore.getState();
  const settings = { ...useSettingsStore.getState().settings } as Partial<AppSettings>;
  for (const key of LOCAL_SETTINGS) delete settings[key];
  return {
    format: BACKUP_FORMAT,
    version: 1,
    createdAt: new Date().toISOString(),
    counts: { transactions: tx.length, accounts: accounts.length },
    data: {
      transactions: tx,
      accounts: accounts.map(({ balance, ...rest }) => rest),
      accountGroups: groups,
      categories: useCategoriesStore.getState().customCategories,
      budgets: useBudgetsStore.getState().budgets,
      notes: useNotesStore.getState().notes,
      settings,
      categoryMemory: useCategoryMemoryStore.getState().memory,
    },
  };
}

/** Reads a backup file's text; throws with a message for the user if it is not one. */
export function parseBackup(text: string): BackupFile {
  let data: any;
  // A .txt copy may come back with a byte-order mark or text around the JSON (from a messenger or a note).
  const clean = text.replace(/^\uFEFF/, '').trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  try { data = JSON.parse(start >= 0 && end > start ? clean.slice(start, end + 1) : clean); } catch { throw new Error(tr('Файл повреждён или это не резервная копия')); }
  // Older «money_manager_backup» exports held only operations and accounts.
  if (data && !data.format && Array.isArray(data.transactions)) {
    return {
      format: BACKUP_FORMAT, version: 1, createdAt: data.exportedAt ?? new Date().toISOString(),
      counts: { transactions: data.transactions.length, accounts: data.accounts?.length ?? 0 },
      data: {
        transactions: data.transactions, accounts: data.accounts ?? [], accountGroups: [], categories: [],
        budgets: [], notes: {}, settings: {},
      },
    };
  }
  if (data?.format !== BACKUP_FORMAT || !data.data || !Array.isArray(data.data.transactions)) {
    throw new Error(tr('Это не резервная копия MoneyDaily'));
  }
  return data as BackupFile;
}

/**
 * Replaces this device's data with the backup. Everything restored is stamped as changed now and
 * the records missing from the backup are marked deleted, so the next sync carries the restored
 * state to the desktop instead of bringing the old one back.
 */
export function restoreBackup(b: BackupFile) {
  const t = stamp();
  const restamp = (items: any[]) => items.map(i => ({ ...i, updatedAt: t }));
  const kept = sharedPart();
  const dropMissing = (collection: SyncCollection, current: { id: string }[], next: { id: string }[]) => {
    const keep = new Set(next.map(i => i.id));
    addTombstones(collection, current.filter(i => !keep.has(i.id)).map(i => i.id));
  };
  const accountsState = useAccountsStore.getState();
  // Shared accounts belong to other people too, so a backup never changes them: the ones on this
  // device stay with their operations, and the backup's own copy of them (also one made before the
  // account was shared) is left out. Otherwise the next sync would delete everyone's newer operations.
  const keptSids = new Set(kept.accounts.map(a => a.shared!.id));
  const skipped = new Set<string>([
    ...kept.accounts.map(a => a.id),
    ...b.data.accounts.filter(a => a.shared && keptSids.has(a.shared.id)).map(a => a.id),
  ]);
  const keptTxIds = new Set(kept.transactions.map(x => x.id));
  const fromBackup = b.data.transactions.filter(x => !keptTxIds.has(x.id) && !skipped.has(x.accountId) && !(x.toAccountId && skipped.has(x.toAccountId)));
  const plus = <T extends { id: string }>(list: T[], extra: T[]) => {
    const have = new Set(list.map(i => i.id));
    return [...list, ...extra.filter(i => !have.has(i.id))];
  };
  const d = {
    ...b.data,
    transactions: [...kept.transactions, ...fromBackup],
    accounts: [...b.data.accounts.filter(a => !skipped.has(a.id)), ...kept.accounts],
    accountGroups: b.data.accountGroups.length ? plus(b.data.accountGroups, kept.groups) : [],
    categories: plus(b.data.categories, kept.categories),
  };
  // A shared account from the backup that this device doesn't have (a new phone): its operations keep
  // their own dates of change, so what the others have changed or deleted since wins.
  const backupShared = new Set<string>(b.data.accounts.filter(a => a.shared && !skipped.has(a.id)).map(a => a.id));
  const keepsDate = (x: any) => keptTxIds.has(x.id) || backupShared.has(x.accountId) || (!!x.toAccountId && backupShared.has(x.toAccountId));
  dropMissing('transactions', useTransactionsStore.getState().transactions, d.transactions);
  dropMissing('accounts', accountsState.accounts, d.accounts);
  // Older backups had no groups: those keep the current ones, so none of them is deleted.
  if (d.accountGroups.length) dropMissing('accountGroups', accountsState.groups, d.accountGroups);
  dropMissing('categories', useCategoriesStore.getState().customCategories, d.categories);
  dropMissing('budgets', useBudgetsStore.getState().budgets, d.budgets);

  // Operations first: account balances are computed from them.
  useTransactionsStore.getState().replaceFromSync(d.transactions.map(x => (keepsDate(x) ? { ...x, receivedAt: t } : { ...x, updatedAt: t })));
  accountsState.replaceFromSync({
    accounts: d.accounts.map(a => ({ ...a, balance: 0, ...(a.shared ? {} : { updatedAt: t }) })),
    // Older backups had no groups: keep the current ones rather than leave accounts without any.
    ...(d.accountGroups.length ? { groups: restamp(d.accountGroups) } : {}),
  });
  useCategoriesStore.getState().replaceFromSync(restamp(d.categories));
  useBudgetsStore.getState().replaceFromSync(restamp(d.budgets));
  const notes: Record<string, any> = {};
  for (const [k, v] of Object.entries(d.notes ?? {})) notes[k] = { ...(v as any), updatedAt: t };
  useNotesStore.getState().replaceFromSync({ ...useNotesStore.getState().notes, ...notes });
  const settings = { ...d.settings };
  for (const key of LOCAL_SETTINGS) delete settings[key];
  if (Object.keys(settings).length) useSettingsStore.getState().update(settings);
  if (d.categoryMemory) useCategoryMemoryStore.setState({ memory: d.categoryMemory });
  AsyncStorage.setItem('@category_memory_v1', JSON.stringify(d.categoryMemory ?? useCategoryMemoryStore.getState().memory)).catch(() => {});
}

/** The shared accounts on this device with everything their operations need. */
function sharedPart() {
  const { accounts: all, groups } = useAccountsStore.getState();
  const accounts = all.filter(a => a.shared);
  const ids = new Set(accounts.map(a => a.id));
  const transactions = useTransactionsStore.getState().transactions
    .filter(t => ids.has(t.accountId) || (!!t.toAccountId && ids.has(t.toAccountId)));
  const own = useCategoriesStore.getState().customCategories;
  const used = new Set(transactions.map(t => t.categoryId));
  for (const c of own) if (used.has(c.id) && c.parentId) used.add(c.parentId);
  return {
    accounts, transactions,
    categories: own.filter(c => used.has(c.id)),
    groups: groups.filter(g => accounts.some(a => a.groupId === g.id)),
  };
}

/**
 * Deletes every operation, account, budget, own category and day note («Очистить все данные»).
 * Shared accounts and their operations stay: they belong to other people too. Deletions are
 * marked for sync, so the desktop is cleared as well instead of bringing the data back.
 */
export function clearAllData() {
  const accountsState = useAccountsStore.getState();
  const { accounts: keepAccounts, transactions: keepTxs, categories: keepCategories } = sharedPart();
  const kept = new Set(keepAccounts.map(a => a.id));
  const keptTxIds = new Set(keepTxs.map(t => t.id));
  const keptCategoryIds = new Set(keepCategories.map(c => c.id));
  addTombstones('transactions', useTransactionsStore.getState().transactions.filter(t => !keptTxIds.has(t.id)).map(t => t.id));
  addTombstones('accounts', accountsState.accounts.filter(a => !kept.has(a.id)).map(a => a.id));
  addTombstones('budgets', useBudgetsStore.getState().budgets.map(b => b.id));
  addTombstones('categories', useCategoriesStore.getState().customCategories.filter(c => !keptCategoryIds.has(c.id)).map(c => c.id));
  // Operations first: account balances are computed from them.
  useTransactionsStore.getState().replaceFromSync(keepTxs);
  accountsState.replaceFromSync({ accounts: keepAccounts });
  useBudgetsStore.getState().replaceFromSync([]);
  useCategoriesStore.getState().replaceFromSync(keepCategories);
  useNotesStore.getState().replaceFromSync({});
  useTransactionsStore.getState().clearLastAction();
}

// ---------- files on the phone ----------

const isNative = Platform.OS !== 'web';

function backupsDir() {
  const { Directory, Paths } = require('expo-file-system');
  const dir = new Directory(Paths.document, 'backups');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

const fileName = (auto: boolean) => `${PREFIX}${format(new Date(), 'yyyy-MM-dd_HHmmss')}${auto ? '' : '_manual'}.json`;

function entryOf(file: any): BackupEntry | null {
  const m = /^moneycontrol_(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})(_manual|_before_restore)?\.json$/.exec(file.name);
  if (!m) return null;
  const date = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return { name: file.name, uri: file.uri, date, size: file.size ?? 0, auto: !m[7] };
}

/** The folder the user chose for copies (Android), or null for the app's own storage. */
function chosenDir(s: BackupSettings = backupSettings()) {
  if (!s.folderUri || Platform.OS !== 'android') return null;
  const { Directory } = require('expo-file-system');
  return new Directory(s.folderUri);
}

// A file in a chosen folder may come back without its extension.
const entryOfAny = (f: any): BackupEntry | null =>
  entryOf({ name: f.name?.endsWith('.json') ? f.name : `${f.name}.json`, uri: f.uri, size: f.size });

/** Copies on this device, newest first: in the chosen folder and in the app's own storage. */
export function listBackups(): BackupEntry[] {
  if (!isNative) return [];
  const seen = new Set<string>();
  const out: BackupEntry[] = [];
  const add = (list: () => any[]) => {
    try {
      for (const f of list()) {
        const e = entryOfAny(f);
        if (e && !seen.has(e.name)) { seen.add(e.name); out.push(e); }
      }
    } catch {}
  };
  add(() => chosenDir()?.list() ?? []);
  add(() => backupsDir().list());
  return out.sort((a, b) => b.date.getTime() - a.date.getTime());
}

/** Keeps the newest `keep` automatic copies in the folder; copies made by hand stay. */
function prune(entries: { name: string; auto: boolean; date: Date; file: any }[], keep: number) {
  entries
    .filter(e => e.auto)
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(keep)
    .forEach(e => { try { e.file.delete(); } catch {} });
}

/**
 * Writes a copy into the folder the user chose. Returns its file, or null when no folder is chosen
 * or it cannot be written (then the copy goes to the app's own storage instead).
 */
async function writeToChosen(name: string, text: string, s: BackupSettings, auto: boolean) {
  const dir = chosenDir(s);
  if (!dir) return null;
  try {
    const file = dir.createFile(name.replace(/\.json$/, ''), 'application/json');
    await file.write(text);
    if (auto) {
      prune(dir.list().map((f: any) => { const e = entryOfAny(f); return e ? { ...e, file: f } : null; }).filter(Boolean), s.keep);
    }
    useBackupStatus.setState({ folderError: null });
    return file;
  } catch {
    useBackupStatus.setState({ folderError: tr('Не удалось сохранить в выбранную папку, копия сохранена в памяти приложения. Выберите папку заново.') });
    return null;
  }
}

/** Makes a copy now. Returns its entry (on the phone) after saving. */
export async function createBackup(kind: 'auto' | 'manual' | 'before_restore' = 'manual'): Promise<BackupEntry | null> {
  const text = JSON.stringify(buildBackup());
  if (!isNative) {
    const { saveBinary } = require('./files');
    await saveBinary(new TextEncoder().encode(text), fileName(false), 'application/json');
    return null;
  }
  const s = backupSettings();
  const name = kind === 'before_restore' ? fileName(false).replace('_manual', '_before_restore') : fileName(kind === 'auto');
  const { File } = require('expo-file-system');
  // The copy goes to the folder the user chose, or else to the app's own storage.
  let file = await writeToChosen(name, text, s, kind === 'auto');
  if (!file) {
    const dir = backupsDir();
    file = new File(dir, name);
    file.create({ overwrite: true });
    await file.write(text);
    if (kind === 'auto') prune(dir.list().map((f: any) => { const e = entryOf(f); return e ? { ...e, file: f } : null; }).filter(Boolean), s.keep);
  }
  if (kind === 'auto') await AsyncStorage.setItem(LAST_AUTO_KEY, String(Date.now()));
  // The upload can take a while on a slow network; it does not hold up the copy on the phone.
  if (kind !== 'before_restore') sendToDrive(name, text, s);
  useBackupStatus.setState({ lastAt: Date.now() });
  return entryOfAny(file);
}

async function sendToDrive(name: string, text: string, s: BackupSettings) {
  if (!s.drive || Platform.OS !== 'android') return;
  const { uploadToDrive, driveErrorText } = require('./gdrive');
  useBackupStatus.setState({ driveBusy: true });
  try {
    const folderId = await uploadToDrive(name, text, s.keep, s.drive.folderId);
    const cur = backupSettings();
    if (cur.drive && cur.drive.folderId !== folderId) {
      useSettingsStore.getState().update({ backup: { ...cur, drive: { ...cur.drive, folderId } } });
    }
    useBackupStatus.setState({ driveAt: Date.now(), driveError: null });
  } catch (e) {
    useBackupStatus.setState({ driveError: driveErrorText(e) });
  } finally {
    useBackupStatus.setState({ driveBusy: false });
  }
}

/** Called on start and whenever the app comes back: makes the automatic copy when it is due. */
export async function runAutoBackup() {
  if (!isNative) return;
  const s = backupSettings();
  if (!s.enabled) return;
  // Nothing to protect yet on a fresh install.
  if (useTransactionsStore.getState().transactions.length === 0) return;
  const last = Number(await AsyncStorage.getItem(LAST_AUTO_KEY)) || 0;
  useBackupStatus.setState({ lastAt: useBackupStatus.getState().lastAt ?? (last || null) });
  if (Date.now() - last < FREQUENCY_MS[s.frequency]) return;
  try { await createBackup('auto'); } catch {}
}

export async function readBackupFile(uri: string): Promise<BackupFile> {
  const { File } = require('expo-file-system');
  return parseBackup(await new File(uri).text());
}

export function deleteBackup(uri: string) {
  const { File } = require('expo-file-system');
  try { new File(uri).delete(); } catch {}
}

/** Sends a copy as .json, or as .txt for messengers and mail that refuse .json files. */
export async function shareBackup(uri: string, asText = false) {
  const Sharing = require('expo-sharing');
  if (!asText) {
    await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: tr('Резервная копия') });
    return;
  }
  const { File, Paths } = require('expo-file-system');
  const src = new File(uri);
  const txt = new File(Paths.cache, (src.name ?? 'moneycontrol_backup.json').replace(/\.json$/i, '') + '.txt');
  txt.create({ overwrite: true });
  await txt.write(await src.text());
  await Sharing.shareAsync(txt.uri, { mimeType: 'text/plain', dialogTitle: tr('Резервная копия (.txt)') });
}

/** Web: downloads the current data as a .txt copy. */
export async function downloadBackupText() {
  const { saveBinary } = require('./files');
  await saveBinary(new TextEncoder().encode(JSON.stringify(buildBackup())), fileName(false).replace(/\.json$/, '.txt'), 'text/plain');
}

/** Lets the user pick a backup file (from Files, Drive, a messenger download…). */
export async function pickBackupFile(): Promise<BackupFile | null> {
  const DocumentPicker = require('expo-document-picker');
  const res = await DocumentPicker.getDocumentAsync({
    type: Platform.OS === 'web' ? '.json,.txt,application/json,text/plain' : ['application/json', 'text/plain', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];
  if (Platform.OS === 'web') {
    const blob: Blob = asset.file ?? await (await fetch(asset.uri)).blob();
    return parseBackup(await blob.text());
  }
  return readBackupFile(asset.uri);
}

/** Android: asks for the folder copies are saved to. Returns its name, or null if cancelled. */
export async function pickBackupFolder(): Promise<{ uri: string; name: string } | null> {
  if (Platform.OS !== 'android') return null;
  try {
    const { Directory } = require('expo-file-system');
    const dir = await Directory.pickDirectoryAsync();
    if (!dir) return null;
    const name = decodeURIComponent(dir.uri).split(/[/:]/).filter(Boolean).pop() ?? 'Папка';
    return { uri: dir.uri, name };
  } catch {
    return null;
  }
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return tr('{bytes} Б', { bytes });
  if (bytes < 1024 * 1024) return tr('{v0} КБ', { v0: Math.round(bytes / 1024) });
  return tr('{v0} МБ', { v0: (bytes / 1024 / 1024).toFixed(1) });
}
