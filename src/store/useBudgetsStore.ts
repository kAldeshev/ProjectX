import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Budget, BudgetPeriod } from '../types';
import { startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear } from '../utils/dateUtils';
import { stamp, stampMissing, addTombstones } from './syncMeta';
import { loadGuarded, writeGuarded } from './safeStorage';

export const BUDGETS_KEY = '@budgets_v2';

const persist = (budgets: Budget[]) => writeGuarded(BUDGETS_KEY, JSON.stringify(budgets));

interface BudgetsState {
  budgets: Budget[];
  load: () => Promise<void>;
  add: (data: Omit<Budget, 'id' | 'createdAt'>) => void;
  update: (id: string, data: Partial<Budget>) => void;
  remove: (id: string) => void;
  getBudgetPeriodRange: (budget: Budget, date: Date) => { start: Date; end: Date };
  replaceFromSync: (budgets: Budget[]) => void;
}

export const useBudgetsStore = create<BudgetsState>((set, get) => ({
  budgets: [],

  load: async () => {
    await loadGuarded(BUDGETS_KEY, async () => {
      const raw = await AsyncStorage.getItem(BUDGETS_KEY);
      if (!raw) return;
      const { items, changed } = stampMissing<Budget>(JSON.parse(raw));
      // Weekly budgets are gone: one becomes a monthly budget of the same pace.
      let migrated = false;
      const budgets = items.map(b => {
        if (b.period !== 'weekly') return b;
        migrated = true;
        return { ...b, period: 'monthly' as const, limit: Math.round((b.limit * 52) / 12), updatedAt: stamp() };
      });
      set({ budgets });
      if (changed || migrated) return () => persist(budgets);
    });
  },

  add: (data) => {
    let id = `bgt_${Date.now()}`;
    for (let n = 1; get().budgets.some(b => b.id === id); n++) id = `bgt_${Date.now()}_${n}`;
    const budget: Budget = {
      ...data,
      id,
      createdAt: new Date().toISOString(),
      updatedAt: stamp(),
    };
    set(s => {
      const budgets = [...s.budgets, budget];
      persist(budgets);
      return { budgets };
    });
  },

  update: (id, data) => set(s => {
    const budgets = s.budgets.map(b => b.id === id ? { ...b, ...data, updatedAt: stamp() } : b);
    persist(budgets);
    return { budgets };
  }),

  remove: (id) => set(s => {
    const budgets = s.budgets.filter(b => b.id !== id);
    addTombstones('budgets', [id]);
    persist(budgets);
    return { budgets };
  }),

  getBudgetPeriodRange: (budget, date) => {
    switch (budget.period) {
      case 'weekly':
        return { start: startOfWeek(date, { weekStartsOn: 1 }), end: endOfWeek(date, { weekStartsOn: 1 }) };
      case 'yearly':
        return { start: startOfYear(date), end: endOfYear(date) };
      default:
        return { start: startOfMonth(date), end: endOfMonth(date) };
    }
  },

  replaceFromSync: (budgets) => {
    persist(budgets);
    set({ budgets });
  },
}));
