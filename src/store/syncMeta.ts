import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadGuarded, writeGuarded } from './safeStorage';

export type SyncCollection = 'transactions' | 'accounts' | 'accountGroups' | 'categories' | 'budgets';

export const TOMBSTONES_KEY = '@tombstones_v1';

let tombstones: Partial<Record<SyncCollection, Record<string, number>>> = {};

export const stamp = () => Date.now();

export async function loadTombstones() {
  await loadGuarded(TOMBSTONES_KEY, async () => {
    const raw = await AsyncStorage.getItem(TOMBSTONES_KEY);
    if (raw) tombstones = JSON.parse(raw);
  });
}

/** Marks records deleted. `t`: when, for a deletion made on another device. */
export function addTombstones(collection: SyncCollection, ids: string[], t = stamp()) {
  if (ids.length === 0) return;
  const bucket = { ...(tombstones[collection] ?? {}) };
  for (const id of ids) bucket[id] = t;
  tombstones = { ...tombstones, [collection]: bucket };
  writeGuarded(TOMBSTONES_KEY, JSON.stringify(tombstones));
}

export function getTombstones() {
  return tombstones;
}

// Records saved before sync existed get an old timestamp, so any real edit on another device wins,
// but they still beat never-saved built-in defaults (updatedAt undefined = 0).
export function stampMissing<T extends { updatedAt?: number; createdAt?: string }>(items: T[]) {
  let changed = false;
  const result = items.map(item => {
    if (item.updatedAt) return item;
    changed = true;
    return { ...item, updatedAt: (item.createdAt && Date.parse(item.createdAt)) || 1 };
  });
  return { items: result, changed };
}
