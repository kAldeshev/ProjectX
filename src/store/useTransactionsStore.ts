import { create } from 'zustand';
import { Transaction } from '../types';
import { parseISO, isSameMonth } from '../utils/dateUtils';
import { stamp, stampMissing, addTombstones } from './syncMeta';
import { isReady, loadGuarded } from './safeStorage';
import { TRANSACTIONS_KEY, moveToParts, readTransactions, saveTransactions } from './transactionStorage';
import { useCategoryMemoryStore } from './useCategoryMemoryStore';
import { getCategoryById, inCategory } from '../data/categories';
import { signedAmount } from '../utils/amounts';
import { tr } from '../i18n';

const persist = saveTransactions;

interface MonthSummary {
  income: number;
  expense: number;
  net: number;
}

interface TransactionsState {
  transactions: Transaction[];
  load: () => Promise<void>;
  add: (data: Omit<Transaction, 'id'>) => void;
  update: (id: string, data: Partial<Transaction>) => void;
  remove: (id: string) => void;
  /** Changes several operations at once (desktop table); undone together. */
  bulkUpdate: (changes: { id: string; data: Partial<Transaction> }[]) => void;
  /** Deletes several operations at once (desktop table); undone together. */
  bulkRemove: (ids: string[]) => void;
  clearAll: () => void;
  getByAccount: (accountId: string) => Transaction[];
  getByMonth: (date: Date) => Transaction[];
  getMonthSummary: (date: Date) => MonthSummary;
  getRecentTransactions: (count: number) => Transaction[];
  getCategoryTotal: (categoryId: string, start: Date, end: Date) => number;
  toggleFavorite: (id: string) => void;
  replaceFromSync: (transactions: Transaction[]) => void;
  /** The user's last add, change or delete, kept in memory so it can be undone. */
  lastAction: LastAction | null;
  undoLast: () => void;
  clearLastAction: () => void;
  /**
   * Adds the copies made by auto-operations and moves their schedules on, without counting
   * as a user action (no undo, no category learning).
   */
  applyAutoOperations: (created: Transaction[], nextDates: Record<string, string>) => void;
}

/**
 * Refunds were first saved as income in the «Возврат» category. They are now expenses in
 * the purchase's own category marked isRefund, so they lower that category's spending.
 */
function migrateRefunds(list: Transaction[]): { items: Transaction[]; migrated: boolean } {
  let migrated = false;
  const items = list.map(t => {
    if (t.type !== 'income' || !t.refundOf) return t;
    const original = list.find(o => o.id === t.refundOf);
    if (!original || original.type !== 'expense') return t;
    migrated = true;
    return { ...t, type: 'expense' as const, categoryId: original.categoryId, isRefund: true, updatedAt: stamp() };
  });
  return { items, migrated };
}

/** Teaches the category memory from an operation the user saved. */
function learnCategory(t: Pick<Transaction, 'type' | 'note' | 'detail' | 'categoryId' | 'isRefund'>) {
  if (t.type === 'transfer' || t.type === 'adjustment' || t.isRefund || !t.categoryId || t.categoryId.startsWith('balance_adj')) return;
  // The «Исходная сумма: 5 $» line the voice input adds says nothing about the category.
  const origin = tr('Исходная сумма: {amount}').split('{amount}')[0];
  const note = (t.note ?? '').split('\n').filter(l => !l.startsWith(origin)).join(' ');
  const text = [note, t.detail].filter(Boolean).join(' ');
  if (text.trim()) useCategoryMemoryStore.getState().learn(text, t.categoryId, t.type);
}

export type LastAction =
  | { kind: 'add'; after: Transaction; at: number }
  | { kind: 'update'; before: Transaction; after: Transaction; at: number }
  | { kind: 'remove'; before: Transaction; at: number }
  | { kind: 'bulkUpdate'; before: Transaction[]; at: number }
  | { kind: 'bulkRemove'; before: Transaction[]; at: number };

const newTxId = () => `tx_${Date.now()}_${Math.random().toString(36).slice(2)}`;

export const useTransactionsStore = create<TransactionsState>((set, get) => ({
  transactions: [],
  lastAction: null,

  load: async () => {
    // Loaded before (by a widget): the list in memory is the newest one.
    if (isReady(TRANSACTIONS_KEY)) return;
    await loadGuarded(TRANSACTIONS_KEY, async () => {
      const saved = await readTransactions();
      if (!saved) return;
      const { items: stamped, changed } = stampMissing<Transaction>(saved.list);
      const { items, migrated } = migrateRefunds(stamped);
      set({ transactions: items });
      if (saved.old) return () => moveToParts(items);
      if (changed || migrated) return () => persist(items);
    });
  },

  add: (data) => {
    const tx: Transaction = {
      ...data,
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      updatedAt: stamp(),
    };
    set(s => {
      const transactions = [tx, ...s.transactions];
      persist(transactions);
      return { transactions, lastAction: { kind: 'add', after: tx, at: Date.now() } };
    });
    learnCategory(tx);
  },

  update: (id, data) => set(s => {
    const before = s.transactions.find(t => t.id === id);
    if (!before) return {};
    const after = { ...before, ...data, updatedAt: stamp() };
    const transactions = s.transactions.map(t => t.id === id ? after : t);
    persist(transactions);
    // A changed category or text is the user teaching which category the words belong to.
    if (after.categoryId !== before.categoryId || after.note !== before.note || after.detail !== before.detail) {
      learnCategory(after);
    }
    return { transactions, lastAction: { kind: 'update', before, after, at: Date.now() } };
  }),

  remove: (id) => set(s => {
    const before = s.transactions.find(t => t.id === id);
    const transactions = s.transactions.filter(t => t.id !== id);
    addTombstones('transactions', [id]);
    persist(transactions);
    return { transactions, lastAction: before ? { kind: 'remove', before, at: Date.now() } : s.lastAction };
  }),

  bulkUpdate: (changes) => set(s => {
    const byId = new Map(changes.map(c => [c.id, c.data]));
    const before: Transaction[] = [];
    const t = stamp();
    const transactions = s.transactions.map(x => {
      const data = byId.get(x.id);
      if (!data) return x;
      before.push(x);
      return { ...x, ...data, updatedAt: t };
    });
    if (!before.length) return {};
    persist(transactions);
    return { transactions, lastAction: { kind: 'bulkUpdate', before, at: Date.now() } };
  }),

  bulkRemove: (ids) => set(s => {
    const gone = new Set(ids);
    const before = s.transactions.filter(x => gone.has(x.id));
    if (!before.length) return {};
    const transactions = s.transactions.filter(x => !gone.has(x.id));
    addTombstones('transactions', before.map(x => x.id));
    persist(transactions);
    return { transactions, lastAction: { kind: 'bulkRemove', before, at: Date.now() } };
  }),

  // Undoing goes straight to the list, so it is not itself recorded as an action to undo.
  undoLast: () => set(s => {
    const a = s.lastAction;
    if (!a) return {};
    let transactions = s.transactions;
    if (a.kind === 'add') {
      transactions = transactions.filter(t => t.id !== a.after.id);
      addTombstones('transactions', [a.after.id]);
    } else if (a.kind === 'update') {
      transactions = transactions.map(t => t.id === a.before.id ? { ...a.before, updatedAt: stamp() } : t);
    } else if (a.kind === 'remove') {
      // The deleted id is already a tombstone for sync, so the operation comes back under a new id.
      const restored = { ...a.before, id: newTxId(), updatedAt: stamp() };
      transactions = [restored, ...transactions];
    } else if (a.kind === 'bulkUpdate') {
      const prev = new Map(a.before.map(x => [x.id, x]));
      transactions = transactions.map(x => prev.has(x.id) ? { ...prev.get(x.id)!, updatedAt: stamp() } : x);
    } else {
      transactions = [...a.before.map(x => ({ ...x, id: newTxId(), updatedAt: stamp() })), ...transactions];
    }
    persist(transactions);
    return { transactions, lastAction: null };
  }),

  clearLastAction: () => set({ lastAction: null }),

  applyAutoOperations: (created, nextDates) => set(s => {
    if (!created.length && !Object.keys(nextDates).length) return {};
    const t = stamp();
    const stampedCreated = created.map(c => ({ ...c, updatedAt: t }));
    const transactions = [
      ...stampedCreated,
      ...s.transactions.map(x => (nextDates[x.id] ? { ...x, recurringNext: nextDates[x.id], updatedAt: t } : x)),
    ];
    persist(transactions);
    return { transactions };
  }),

  clearAll: () => {
    addTombstones('transactions', get().transactions.map(t => t.id));
    persist([]);
    set({ transactions: [] });
  },

  getByAccount: (accountId) => get().transactions.filter(
    t => t.accountId === accountId || t.toAccountId === accountId,
  ),

  getByMonth: (date) => get().transactions.filter(t => isSameMonth(parseISO(t.date), date)),

  getMonthSummary: (date) => {
    const mt = get().transactions.filter(t => isSameMonth(parseISO(t.date), date));
    const income = mt.filter(t => t.type === 'income').reduce((s, t) => s + signedAmount(t), 0);
    const expense = mt.filter(t => t.type === 'expense').reduce((s, t) => s + signedAmount(t), 0);
    return { income, expense, net: income - expense };
  },

  getRecentTransactions: (count) =>
    [...get().transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, count),

  getCategoryTotal: (categoryId, start, end) => {
    // Income budgets add up income in their category, all others spending.
    const kind = getCategoryById(categoryId)?.type === 'income' ? 'income' : 'expense';
    return get().transactions
      .filter(t => {
        const d = parseISO(t.date);
        // A budget is set on a parent category, so its subcategories count towards it too.
        return inCategory(t, categoryId) && t.type === kind && d >= start && d <= end;
      })
      .reduce((s, t) => s + signedAmount(t), 0);
  },

  toggleFavorite: (id) => set(s => {
    const transactions = s.transactions.map(t =>
      t.id === id ? { ...t, isFavorite: !t.isFavorite, updatedAt: stamp() } : t,
    );
    persist(transactions);
    return { transactions };
  }),

  // Records already carry their own updatedAt from the other device; keep it as is.
  replaceFromSync: (transactions) => {
    persist(transactions);
    set({ transactions });
  },
}));
