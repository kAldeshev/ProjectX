import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Budget, BudgetPeriod } from '../types';
import { startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear } from '../utils/dateUtils';
import { stamp, stampMissing, addTombstones } from './syncMeta';

const BUDGETS_KEY = '@budgets_v2';

const persist = (budgets: Budget[]) => AsyncStorage.setItem(BUDGETS_KEY, JSON.stringify(budgets));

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
    try {
      const raw = await AsyncStorage.getItem(BUDGETS_KEY);
      if (!raw) return;
      const { items, changed } = stampMissing<Budget>(JSON.parse(raw));
      if (changed) persist(items);
      set({ budgets: items });
    } catch {}
  },

  add: (data) => {
    const budget: Budget = {
      ...data,
      id: `bgt_${Date.now()}`,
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
