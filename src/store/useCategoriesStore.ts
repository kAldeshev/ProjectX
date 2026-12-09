import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Category } from '../types';
import { stamp, stampMissing, addTombstones } from './syncMeta';
import { ALL_CATEGORIES, softenCategoryColor } from '../data/categories';

const soften = (list: Category[]) => list.map(c => ({ ...c, color: softenCategoryColor(c.color) }));

const KEY = '@custom_categories_v1';

const persist = (categories: Category[]) => AsyncStorage.setItem(KEY, JSON.stringify(categories));

interface CategoriesState {
  customCategories: Category[];
  load: () => Promise<void>;
  add: (cat: Omit<Category, 'id'>) => void;
  update: (id: string, data: Partial<Category>) => void;
  remove: (id: string) => void;
  replaceFromSync: (categories: Category[]) => void;
}

export const useCategoriesStore = create<CategoriesState>((set) => ({
  customCategories: [],

  load: async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (!raw) return;
      const parsed: Category[] = JSON.parse(raw);
      const { items: stamped, changed } = stampMissing<Category>(parsed);
      const items = soften(stamped);
      const recoloured = items.some((c, i) => c.color !== stamped[i].color);
      if (changed || recoloured) persist(items);
      set({ customCategories: items });
    } catch {}
  },

  add: (data) => {
    const cat: Category = { ...data, id: `custom_${Date.now()}`, updatedAt: stamp() };
    set(s => {
      const customCategories = [...s.customCategories, cat];
      persist(customCategories);
      return { customCategories };
    });
  },

  update: (id, data) => set(s => {
    // The first change to a built-in category stores it as a record with the same id.
    const exists = s.customCategories.some(c => c.id === id);
    const builtin = ALL_CATEGORIES.find(c => c.id === id);
    const customCategories = exists
      ? s.customCategories.map(c => c.id === id ? { ...c, ...data, updatedAt: stamp() } : c)
      : builtin ? [...s.customCategories, { ...builtin, ...data, id, updatedAt: stamp() }] : s.customCategories;
    persist(customCategories);
    return { customCategories };
  }),

  remove: (id) => set(s => {
    const customCategories = s.customCategories.filter(c => c.id !== id);
    addTombstones('categories', [id]);
    persist(customCategories);
    return { customCategories };
  }),

  replaceFromSync: (incoming) => {
    const customCategories = soften(incoming);
    persist(customCategories);
    set({ customCategories });
  },
}));
