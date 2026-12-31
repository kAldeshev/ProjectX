// Going on after saved data could not be read (see src/store/safeStorage.ts): the unread parts come
// from a backup, or start empty. What was read well stays. Records keep their own dates of change and
// both syncs start over, so newer versions on the computer and in shared accounts win and come back.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppSettings } from '../types';
import { markReady, useStorageHealth } from '../store/safeStorage';
import { getTombstones, SyncCollection, TOMBSTONES_KEY } from '../store/syncMeta';
import { TRANSACTIONS_KEY } from '../store/transactionStorage';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { ACCOUNTS_KEY, useAccountsStore } from '../store/useAccountsStore';
import { BUDGETS_KEY, useBudgetsStore } from '../store/useBudgetsStore';
import { CATEGORIES_KEY, useCategoriesStore } from '../store/useCategoriesStore';
import { NOTES_KEY, useNotesStore } from '../store/useNotesStore';
import { SETTINGS_KEY, useSettingsStore } from '../store/useSettingsStore';
import { hasPin } from './appLock';
import type { BackupFile } from './backup';

async function patchSaved(key: string, patch: object) {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) await AsyncStorage.setItem(key, JSON.stringify({ ...JSON.parse(raw), ...patch }));
  } catch {}
}

/** Call before the syncs start. */
export async function recoverUnread(backup: BackupFile | null) {
  const failed = useStorageHealth.getState().failed;
  const d = backup?.data;
  // Deleted after the copy was made: stays deleted.
  const alive = (name: SyncCollection, list: any[]) => {
    const dead = getTombstones()[name] ?? {};
    return list.filter(x => !((dead[x.id] ?? 0) >= (x.updatedAt ?? 1)));
  };

  await patchSaved('@sync_v1', { since: 0, lastPush: 0 });
  await patchSaved('@shared_v1', { cursor: {} });

  const redo: Record<string, () => unknown> = {
    [TOMBSTONES_KEY]: () => AsyncStorage.removeItem(TOMBSTONES_KEY),
    [TRANSACTIONS_KEY]: () => useTransactionsStore.getState().replaceFromSync(alive('transactions', d?.transactions ?? [])),
    [ACCOUNTS_KEY]: () => {
      const now = useAccountsStore.getState();
      now.replaceFromSync({
        accounts: d?.accounts.length ? alive('accounts', d.accounts).map(a => ({ ...a, balance: 0 })) : now.accounts,
        groups: d?.accountGroups.length ? alive('accountGroups', d.accountGroups) : now.groups,
      });
    },
    [CATEGORIES_KEY]: () => useCategoriesStore.getState().replaceFromSync(alive('categories', d?.categories ?? [])),
    [BUDGETS_KEY]: () => useBudgetsStore.getState().replaceFromSync(alive('budgets', d?.budgets ?? [])),
    [NOTES_KEY]: () => useNotesStore.getState().replaceFromSync(d?.notes ?? {}),
    [SETTINGS_KEY]: async () => {
      const saved = d?.settings ?? {};
      const settings = { ...useSettingsStore.getState().settings, ...saved };
      // The lock is a setting of this device and not in backups; a PIN is kept only while it is on.
      if (await hasPin().catch(() => false)) settings.lockEnabled = true;
      const old: Partial<Record<keyof AppSettings, number>> = {};
      for (const key of Object.keys(saved) as (keyof AppSettings)[]) old[key] = 1;
      useSettingsStore.getState().replaceFromSync(settings, old);
    },
  };
  // Operations before accounts: balances are computed from them.
  for (const [key, run] of Object.entries(redo)) {
    if (!failed.includes(key)) continue;
    markReady(key);
    await run();
  }
}
