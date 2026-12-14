import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Remembers which category the user picks for which words, so the next "кофе" or
 * "Magnum" lands in the right category on its own. Everything stays on this device:
 * each user has a small dictionary of their own, so it needs no server and does not
 * grow with the number of users. The dictionary is capped, dropping the least recently
 * used entries first.
 */

const KEY = '@category_memory_v1';
const MAX_ENTRIES = 1500;
const MIN_WORD = 3;

// Words that say nothing about the category.
const STOP_WORDS = new Set([
  'для', 'это', 'еще', 'ещё', 'все', 'всё', 'как', 'что', 'при', 'без', 'над', 'под', 'про',
  'тенге', 'тг', 'руб', 'рублей', 'доллар', 'долларов', 'сегодня', 'вчера', 'купил', 'купила',
  'потратил', 'потратила', 'оплата', 'оплатил', 'оплатила', 'расход', 'доход', 'перевод',
  // Spending and paying words, accounts and money words: said with any category.
  'потрачено', 'потратили', 'потрачен', 'заплатил', 'заплатила', 'заплачено', 'списано', 'списали', 'отдал', 'отдала',
  'счет', 'счета', 'счету', 'счетом', 'карта', 'карты', 'карте', 'карту', 'картой', 'карточка', 'карточкой',
  'наличные', 'наличными', 'наличка', 'наличкой', 'налом', 'деньги', 'денег', 'сумма', 'суммы', 'исходная',
  'евро', 'лир', 'лира', 'лиры', 'рубль', 'рубля', 'доллара', 'юаней', 'теңге',
  'spent', 'paid', 'pay', 'from', 'account', 'card', 'cash', 'money', 'amount', 'original', 'dollars', 'dollar', 'euro', 'euros',
]);

interface Entry {
  categoryId: string;
  type: 'expense' | 'income';
  count: number;
  usedAt: number;
}

type Memory = Record<string, Entry>;

/** Lowercased words of the text without numbers, punctuation and filler words. */
export function memoryWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^a-zа-я]+/)
    .filter(w => w.length >= MIN_WORD && !STOP_WORDS.has(w));
}

const phraseKey = (words: string[]) => `p:${words.join(' ')}`;
const wordKey = (word: string) => `w:${word}`;

interface CategoryMemoryState {
  memory: Memory;
  load: () => Promise<void>;
  /** Records that this text was filed under this category. */
  learn: (text: string, categoryId: string, type: 'expense' | 'income') => void;
  /** The category the user usually picks for this text, or null when nothing is known. */
  suggest: (text: string, type: 'expense' | 'income') => string | null;
  clear: () => void;
}

const persist = (memory: Memory) => AsyncStorage.setItem(KEY, JSON.stringify(memory)).catch(() => {});

export const useCategoryMemoryStore = create<CategoryMemoryState>((set, get) => ({
  memory: {},

  load: async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) set({ memory: JSON.parse(raw) });
    } catch {}
  },

  learn: (text, categoryId, type) => {
    const words = memoryWords(text);
    if (!words.length || !categoryId) return;
    const now = Date.now();
    const memory = { ...get().memory };
    const keys = [phraseKey(words), ...words.map(wordKey)];
    for (const key of new Set(keys)) {
      const prev = memory[key];
      // A different choice for the same words replaces the old one: the user corrected it.
      memory[key] = prev && prev.categoryId === categoryId && prev.type === type
        ? { ...prev, count: prev.count + 1, usedAt: now }
        : { categoryId, type, count: 1, usedAt: now };
    }
    const entries = Object.entries(memory);
    if (entries.length > MAX_ENTRIES) {
      entries.sort((a, b) => b[1].usedAt - a[1].usedAt);
      const kept = Object.fromEntries(entries.slice(0, MAX_ENTRIES));
      set({ memory: kept });
      persist(kept);
      return;
    }
    set({ memory });
    persist(memory);
  },

  suggest: (text, type) => {
    const words = memoryWords(text);
    if (!words.length) return null;
    const memory = get().memory;
    // The whole phrase seen before is the surest sign.
    const phrase = memory[phraseKey(words)];
    if (phrase && phrase.type === type) return phrase.categoryId;
    // Otherwise the words vote, each by how often it was filed under a category.
    const votes = new Map<string, number>();
    for (const w of words) {
      const e = memory[wordKey(w)];
      if (e && e.type === type) votes.set(e.categoryId, (votes.get(e.categoryId) ?? 0) + e.count);
    }
    let best: string | null = null;
    let bestVotes = 0;
    for (const [id, v] of votes) if (v > bestVotes) { best = id; bestVotes = v; }
    return best;
  },

  clear: () => {
    set({ memory: {} });
    persist({});
  },
}));
