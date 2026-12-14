// «Что нового»: after the app is updated, the first launch shows what changed since the version
// the user had before. The notes are bundled into the app (src/data/releaseNotes.ts), so this
// works without the network. Settings → «Обновления» turns it off.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { RELEASE_NOTES } from '../data/releaseNotes';
import { APP_VERSION, isNewer, updatesConfigured } from './updates';
import { useSettingsStore } from '../store/useSettingsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';

const SEEN_KEY = '@whats_new_seen_v1';
/** After a long break only the latest few versions are shown. */
const MAX_VERSIONS = 5;

export interface WhatsNewEntry { version: string; notes: string }

export const useWhatsNew = create<{ entries: WhatsNewEntry[] }>(() => ({ entries: [] }));

/** Versions newer than `since` up to the installed one, newest first. */
export function notesSince(since: string | null): WhatsNewEntry[] {
  return Object.keys(RELEASE_NOTES)
    .filter(v => !isNewer(v, APP_VERSION) && (since ? isNewer(v, since) : v === APP_VERSION))
    .sort((a, b) => (isNewer(a, b) ? -1 : isNewer(b, a) ? 1 : 0))
    .slice(0, MAX_VERSIONS)
    .map(version => ({ version, notes: RELEASE_NOTES[version] }));
}

/** Called once the data is loaded. Remembers the installed version whether or not anything is shown. */
export async function checkWhatsNew() {
  if (!updatesConfigured) return;
  let seen: string | null = null;
  try { seen = await AsyncStorage.getItem(SEEN_KEY); } catch {}
  if (seen === APP_VERSION) return;
  AsyncStorage.setItem(SEEN_KEY, APP_VERSION).catch(() => {});
  if (useSettingsStore.getState().settings.whatsNewEnabled === false) return;
  // Nothing remembered: either a new install (nothing to tell) or an update from a version made
  // before this window existed (show the installed version's notes). Recorded operations tell them apart.
  if (!seen && !useTransactionsStore.getState().transactions.length) return;
  const entries = notesSince(seen);
  if (entries.length) useWhatsNew.setState({ entries });
}

/** Release notes are short markdown lists: plain lines with bullets. */
export const noteLines = (notes: string) => notes.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  .map(l => l.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '• ').replace(/\*\*(.+?)\*\*/g, '$1'));

export const closeWhatsNew =() => useWhatsNew.setState({ entries: [] });
