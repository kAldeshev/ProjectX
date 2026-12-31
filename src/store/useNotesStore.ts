import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { stamp } from './syncMeta';
import { loadGuarded, writeGuarded } from './safeStorage';

export const NOTES_KEY = '@notes_v1';
const LEGACY_NOTE_KEY = /^note_(\d{4}-\d{2})$/;

export interface MonthNote {
  text: string;
  updatedAt: number;
}

// Keyed by month, 'yyyy-MM'. A cleared note is kept with empty text so the clear syncs too.
type Notes = Record<string, MonthNote>;

const persist = (notes: Notes) => writeGuarded(NOTES_KEY, JSON.stringify(notes));

interface NotesState {
  notes: Notes;
  load: () => Promise<void>;
  setNote: (month: string, text: string) => void;
  replaceFromSync: (notes: Notes) => void;
}

export const useNotesStore = create<NotesState>((set) => ({
  notes: {},

  load: async () => {
    await loadGuarded(NOTES_KEY, async () => {
      const raw = await AsyncStorage.getItem(NOTES_KEY);
      if (raw) {
        set({ notes: JSON.parse(raw) });
        return;
      }
      const legacyKeys = (await AsyncStorage.getAllKeys()).filter(k => LEGACY_NOTE_KEY.test(k));
      if (legacyKeys.length === 0) return;
      const notes: Notes = {};
      for (const [key, text] of await AsyncStorage.multiGet(legacyKeys)) {
        const month = key.match(LEGACY_NOTE_KEY)![1];
        if (text) notes[month] = { text, updatedAt: 1 };
      }
      set({ notes });
      return async () => {
        await persist(notes);
        await AsyncStorage.multiRemove(legacyKeys);
      };
    });
  },

  setNote: (month, text) => set(s => {
    const notes = { ...s.notes, [month]: { text, updatedAt: stamp() } };
    persist(notes);
    return { notes };
  }),

  replaceFromSync: (notes) => {
    persist(notes);
    set({ notes });
  },
}));
