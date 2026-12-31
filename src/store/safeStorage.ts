// Saved data is only overwritten after it has been read. A failed read used to look like an empty
// app, and the next change then replaced everything the user had with that emptiness.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const ready = new Set<string>();

/** Keys that could not be read: while there are any, the app shows StorageRecovery instead of the data. */
export const useStorageHealth = create<{ failed: string[] }>(() => ({ failed: [] }));

export const isReady = (key: string) => ready.has(key);

/** Allows writing the key: its data is in memory, or the user chose to go on without it. */
export function markReady(key: string) {
  ready.add(key);
  if (useStorageHealth.getState().failed.includes(key)) {
    useStorageHealth.setState(s => ({ failed: s.failed.filter(k => k !== key) }));
  }
}

/** Runs a store's load. `read` may return a function that writes migrated data back. */
export async function loadGuarded(key: string, read: () => Promise<void | (() => unknown)>) {
  try {
    const writeBack = await read();
    markReady(key);
    if (writeBack) await writeBack();
  } catch (e) {
    if (ready.has(key)) return; // read well, only the write-back failed
    console.warn('[storage] cannot read', key, e);
    if (!useStorageHealth.getState().failed.includes(key)) {
      useStorageHealth.setState(s => ({ failed: [...s.failed, key] }));
    }
  }
}

/** Saves a value unless its data has not been read. `guard`: the key it was loaded under, if another. */
export async function writeGuarded(key: string, value: string, guard = key): Promise<void> {
  if (ready.has(guard)) await AsyncStorage.setItem(key, value);
}
