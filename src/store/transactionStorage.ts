// Operations on the phone are kept in several rows: Android cannot read a row over about 2 MB, which
// one row with every operation reaches at some 7000 of them. The parts are filled from the oldest
// operation on, so a new one changes only the last part. Parts and their count are written in one
// database transaction. The web and desktop builds have no such limit and keep a single value.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { Transaction } from '../types';
import { isReady } from './safeStorage';

export const TRANSACTIONS_KEY = '@transactions_v2';
const HEAD_KEY = '@transactions_v3';
const partKey = (i: number) => `${HEAD_KEY}_${i}`;
/** Characters; at up to 3 bytes each a part stays well under the limit. */
const PART_SIZE = 250_000;
const inParts = Platform.OS !== 'web';

/** The parts as they are in storage; null: unknown, so all of them are written. */
let stored: string[] | null = null;

function split(list: Transaction[]): string[] {
  const parts: string[] = [];
  let part: string[] = [];
  let size = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const s = JSON.stringify(list[i]);
    if (part.length && size + s.length > PART_SIZE) {
      parts.push(`[${part.join(',')}]`);
      part = [];
      size = 0;
    }
    part.push(s);
    size += s.length + 1;
  }
  if (part.length) parts.push(`[${part.join(',')}]`);
  return parts;
}

/** Everything saved, or null when nothing was. Throws when it cannot be read in full. */
export async function readTransactions(): Promise<{ list: Transaction[]; old: boolean } | null> {
  const head = inParts ? await AsyncStorage.getItem(HEAD_KEY) : null;
  if (!head) {
    const raw = await AsyncStorage.getItem(TRANSACTIONS_KEY);
    return raw ? { list: JSON.parse(raw), old: inParts } : null;
  }
  const { parts: count } = JSON.parse(head) as { parts: number };
  const parts: string[] = [];
  const list: Transaction[] = [];
  for (let i = 0; i < count; i++) {
    const raw = await AsyncStorage.getItem(partKey(i));
    if (raw === null) throw new Error(`part ${i} of ${count} is missing`);
    parts.push(raw);
    for (const t of JSON.parse(raw)) list.push(t);
  }
  stored = parts;
  return { list: list.reverse(), old: false };
}

async function write(list: Transaction[]) {
  if (!inParts) {
    await AsyncStorage.setItem(TRANSACTIONS_KEY, JSON.stringify(list));
    return;
  }
  const parts = split(list);
  const before = stored;
  const changed: [string, string][] = [];
  parts.forEach((p, i) => { if (before?.[i] !== p) changed.push([partKey(i), p]); });
  if (!before || before.length !== parts.length) changed.push([HEAD_KEY, JSON.stringify({ parts: parts.length })]);
  if (!changed.length) return;
  stored = null;
  await AsyncStorage.multiSet(changed);
  stored = parts;
  if (before && before.length > parts.length) {
    await AsyncStorage.multiRemove(before.slice(parts.length).map((_, i) => partKey(parts.length + i)));
  }
}

let next: Transaction[] | null = null;
let running: Promise<void> | null = null;

/** Saves the list; of several changes made during a write only the last is written after it. */
export function saveTransactions(list: Transaction[]): Promise<void> {
  if (!isReady(TRANSACTIONS_KEY)) return Promise.resolve();
  next = list;
  running ??= (async () => {
    while (next) {
      const now = next;
      next = null;
      try { await write(now); } catch (e) { console.warn('[storage] operations not saved', e); }
    }
    running = null;
  })();
  return running;
}

/** Resolves once everything asked to be saved is written. */
export const transactionsSaved = () => running ?? Promise.resolve();

/** The single row of older versions goes once its operations are kept in parts. */
export async function moveToParts(list: Transaction[]) {
  await saveTransactions(list);
  if (stored) await AsyncStorage.removeItem(TRANSACTIONS_KEY);
}
