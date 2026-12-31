import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Account, AccountGroup, Transaction } from '../types';
import { useTransactionsStore } from './useTransactionsStore';
import { stamp, stampMissing, addTombstones } from './syncMeta';
import { loadGuarded, writeGuarded } from './safeStorage';
import { rawSignedAmount } from '../utils/amounts';
import { toMain } from '../utils/currency';

export const ACCOUNTS_KEY = '@accounts_v2';
const GROUPS_KEY = '@account_groups';

const DEFAULT_GROUPS: AccountGroup[] = [
  { id: 'g_wallet', name: 'Кошелек', type: 'wallet', sortOrder: 0 },
  { id: 'g_bank', name: 'Банк', type: 'bank', sortOrder: 1 },
  { id: 'g_deposit', name: 'Депозит', type: 'deposit', sortOrder: 2 },
  { id: 'g_loan', name: 'Кредиты', type: 'loan', sortOrder: 3 },
];

const DEFAULT_ACCOUNTS: Account[] = [
  {
    id: 'acc_1',
    name: 'Наличные',
    type: 'cash',
    groupId: 'g_wallet',
    assetType: 'asset',
    balance: 0,
    openingBalance: 0,
    currency: 'KZT',
    color: '#4A9CF5',
    icon: 'account-balance-wallet',
    isDefault: true,
    includeInTotal: true,
    note: '',
    sortOrder: 0,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'acc_2',
    name: 'Карта',
    type: 'card',
    groupId: 'g_bank',
    assetType: 'asset',
    balance: 0,
    openingBalance: 0,
    currency: 'KZT',
    color: '#32D74B',
    icon: 'credit-card',
    isDefault: false,
    includeInTotal: true,
    note: '',
    sortOrder: 0,
    createdAt: new Date().toISOString(),
  },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

function balanceEffects(transactions: Transaction[]) {
  const effects = new Map<string, number>();
  const bump = (id: string, delta: number) => effects.set(id, (effects.get(id) ?? 0) + delta);
  for (const t of transactions) {
    if (t.type === 'income') bump(t.accountId, t.amount);
    else if (t.type === 'expense') bump(t.accountId, -rawSignedAmount(t));
    else if (t.type === 'adjustment') bump(t.accountId, t.amount);
    else {
      bump(t.accountId, -t.amount);
      if (t.toAccountId) bump(t.toAccountId, t.toAmount ?? t.amount);
    }
  }
  return effects;
}

function withBalances(accounts: Account[]): Account[] {
  const effects = balanceEffects(useTransactionsStore.getState().transactions);
  return accounts.map(a =>
    // Accounts saved before migration keep their stored balance until finishLoad converts them.
    typeof a.openingBalance === 'number'
      ? { ...a, balance: round2(a.openingBalance + (effects.get(a.id) ?? 0)) }
      : a,
  );
}

const persistAccounts = (accounts: Account[]) =>
  writeGuarded(ACCOUNTS_KEY, JSON.stringify(accounts));
const persistGroups = (groups: AccountGroup[]) =>
  writeGuarded(GROUPS_KEY, JSON.stringify(groups), ACCOUNTS_KEY);

/**
 * Every account must sit in an existing group, or the Счета screen cannot show it. A group that is
 * gone (an old backup without groups marked them all deleted, and sync carried that everywhere)
 * comes back stamped now, so the next sync restores it on the other devices too.
 */
function ensureGroups(accounts: Account[], groups: AccountGroup[]): AccountGroup[] | null {
  const have = new Set(groups.map(g => g.id));
  const missing = [...new Set(accounts.map(a => a.groupId).filter(id => id && !have.has(id)))];
  if (!missing.length) return null;
  const t = stamp();
  // Groups of its own come after all the built-in ones.
  let order = [...groups, ...DEFAULT_GROUPS].reduce((m, g) => Math.max(m, g.sortOrder ?? 0), -1);
  const restored = missing.map(id => {
    const def = DEFAULT_GROUPS.find(g => g.id === id);
    return def ? { ...def, updatedAt: t } : { id, name: 'Другое', type: 'other' as const, sortOrder: ++order, updatedAt: t };
  });
  return [...groups, ...restored].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

interface AccountsState {
  accounts: Account[];
  groups: AccountGroup[];
  load: () => Promise<void>;
  finishLoad: () => void;
  add: (account: Omit<Account, 'id' | 'createdAt' | 'openingBalance' | 'updatedAt'>) => void;
  update: (id: string, data: Partial<Account>) => void;
  /** Import: adds accounts that keep the ids operations already refer to. */
  addImported: (accounts: Account[]) => void;
  remove: (id: string) => void;
  getTotalBalance: () => number;
  getAssetTotal: () => number;
  getLiabilityTotal: () => number;
  getById: (id: string) => Account | undefined;
  addGroup: (group: Omit<AccountGroup, 'id'>) => void;
  removeGroup: (id: string) => void;
  getAccountsByGroup: (groupId: string) => Account[];
  replaceFromSync: (data: { accounts?: Account[]; groups?: AccountGroup[] }) => void;
}

export const useAccountsStore = create<AccountsState>((set, get) => ({
  accounts: DEFAULT_ACCOUNTS,
  groups: DEFAULT_GROUPS,

  load: async () => {
    await loadGuarded(ACCOUNTS_KEY, async () => {
      const [rawAccounts, rawGroups] = await Promise.all([
        AsyncStorage.getItem(ACCOUNTS_KEY),
        AsyncStorage.getItem(GROUPS_KEY),
      ]);
      const accounts = rawAccounts ? stampMissing<Account>(JSON.parse(rawAccounts)) : null;
      const groups = rawGroups ? stampMissing<AccountGroup>(JSON.parse(rawGroups)) : null;
      if (accounts) set({ accounts: accounts.items });
      if (groups) set({ groups: groups.items });
      return () => {
        if (accounts?.changed) persistAccounts(accounts.items);
        if (groups?.changed) persistGroups(groups.items);
      };
    });
  },

  // Runs once both accounts and transactions are loaded. Converts the old stored running balance
  // into an opening balance so the displayed balance stays exactly the same.
  finishLoad: () => {
    const effects = balanceEffects(useTransactionsStore.getState().transactions);
    let migrated = false;
    const accounts = get().accounts.map(a => {
      if (typeof a.openingBalance === 'number') return a;
      migrated = true;
      return { ...a, openingBalance: round2((a.balance ?? 0) - (effects.get(a.id) ?? 0)) };
    });
    if (migrated) persistAccounts(accounts);
    set({ accounts: withBalances(accounts) });
    const groups = ensureGroups(accounts, get().groups);
    if (groups) {
      persistGroups(groups);
      set({ groups });
    }
  },

  add: (data) => {
    const account: Account = {
      ...data,
      id: `acc_${Date.now()}`,
      openingBalance: data.balance,
      createdAt: new Date().toISOString(),
      updatedAt: stamp(),
    };
    set(s => {
      const accounts = withBalances([...s.accounts, account]);
      persistAccounts(accounts);
      return { accounts };
    });
  },

  addImported: (list) => {
    if (!list.length) return;
    set(s => {
      const known = new Set(s.accounts.map(a => a.id));
      const fresh = list.filter(a => !known.has(a.id)).map(a => ({ ...a, updatedAt: stamp() }));
      const accounts = withBalances([...s.accounts, ...fresh]);
      persistAccounts(accounts);
      return { accounts };
    });
  },

  // Passing `balance` sets the account's current balance; the opening balance is adjusted to match.
  update: (id, data) => set(s => {
    const { balance, ...rest } = data;
    const effects = typeof balance === 'number'
      ? balanceEffects(useTransactionsStore.getState().transactions)
      : null;
    const accounts = withBalances(s.accounts.map(a => {
      if (a.id !== id) return a;
      const next = { ...a, ...rest, updatedAt: stamp() };
      if (effects && typeof balance === 'number') {
        next.openingBalance = round2(balance - (effects.get(id) ?? 0));
      }
      return next;
    }));
    persistAccounts(accounts);
    return { accounts };
  }),

  remove: (id) => {
    // Its operations stay in the history, reports and totals of income and spending, under
    // the account's name kept on them; transfers stay too, so other balances do not move.
    const account = get().accounts.find(a => a.id === id);
    const txStore = useTransactionsStore.getState();
    const changes = account ? txStore.getByAccount(id).map(t => ({
      id: t.id,
      data: t.accountId === id ? { accountName: account.name } : { toAccountName: account.name },
    })) : [];
    if (changes.length) {
      txStore.bulkUpdate(changes);
      // Not the user's own edit: nothing to undo.
      txStore.clearLastAction();
    }
    set(s => {
      const accounts = s.accounts.filter(a => a.id !== id);
      addTombstones('accounts', [id]);
      persistAccounts(accounts);
      return { accounts };
    });
  },

  getTotalBalance: () => {
    const { accounts } = get();
    return accounts
      .filter(a => a.includeInTotal)
      // Balance = assets − liabilities; a liability counts by the size of the debt, whatever its sign.
      .reduce((sum, a) => sum + toMain(a.assetType === 'asset' ? a.balance : -Math.abs(a.balance), a.currency), 0);
  },

  getAssetTotal: () => {
    const { accounts } = get();
    return accounts
      .filter(a => a.assetType === 'asset' && a.includeInTotal)
      .reduce((sum, a) => sum + toMain(a.balance, a.currency), 0);
  },

  getLiabilityTotal: () => {
    const { accounts } = get();
    return accounts
      .filter(a => a.assetType === 'liability' && a.includeInTotal)
      .reduce((sum, a) => sum + toMain(Math.abs(a.balance), a.currency), 0);
  },

  getById: (id) => get().accounts.find(a => a.id === id),

  addGroup: (data) => {
    const group: AccountGroup = { ...data, id: `g_${Date.now()}`, updatedAt: stamp() };
    set(s => {
      const groups = [...s.groups, group];
      persistGroups(groups);
      return { groups };
    });
  },

  removeGroup: (id) => set(s => {
    const groups = s.groups.filter(g => g.id !== id);
    addTombstones('accountGroups', [id]);
    persistGroups(groups);
    return { groups };
  }),

  getAccountsByGroup: (groupId) => get().accounts.filter(a => a.groupId === groupId),

  replaceFromSync: ({ accounts, groups }) => {
    if (accounts) {
      const next = withBalances(accounts);
      persistAccounts(next);
      set({ accounts: next });
    }
    if (groups) {
      persistGroups(groups);
      set({ groups });
    }
    const repaired = ensureGroups(get().accounts, get().groups);
    if (repaired) {
      persistGroups(repaired);
      set({ groups: repaired });
    }
  },
}));

useTransactionsStore.subscribe((state, prev) => {
  if (state.transactions !== prev.transactions) {
    useAccountsStore.setState(s => ({ accounts: withBalances(s.accounts) }));
  }
});
