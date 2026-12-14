// Anonymous usage statistics — only with the user's consent (asked once; Settings → «Анонимная
// статистика» turns it on or off).
//
// What is counted: how many times a feature was used — which way an operation was entered, the AI
// helpers, the budget screen. Never amounts, texts, notes, category or account names, AI questions,
// e-mail or any account. The counts of each day are kept on the device; completed days are sent once
// a day as one record per month:
//
//   usage/{installId}_{YYYY-MM}   { month, platform, version, lang, lastDay, days, c: { <counter>: n } }
//
// installId is a random number made when statistics are turned on. It is not linked to the person,
// the phone or a Google account, and it is dropped when statistics are turned off (turning them on
// again makes a new one). The server rules (firebase/firestore.rules) accept only these fields and
// counters, only adding to them; nobody can read the records from the app.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { APP_VERSION } from './updates';
import { useSettingsStore } from '../store/useSettingsStore';

const KEY = '@usage_v1';
const FIREBASE = require('../../app.json').expo.extra?.firebase ?? {};

/** Every counter the app may send; the server rules list the same names. */
export const USAGE_COUNTERS = [
  'app_open',
  // How an operation was added.
  'add_form', 'add_voice', 'add_line', 'add_receipt', 'add_step', 'add_favorite', 'add_copy', 'add_refund',
  // Opened from a home-screen widget.
  'widget_open',
  // AI: «Уточнить через AI», voice/line operations saved as the AI read them, receipts read by AI, questions about finances.
  'ai_refine', 'add_voice_ai', 'ai_receipt', 'ai_ask',
  // Budget: the screen opened, a category budget saved, the monthly limit set.
  'budget_open', 'budget_add', 'limit_set',
] as const;
export type UsageCounter = typeof USAGE_COUNTERS[number];

type DayCounts = Partial<Record<UsageCounter, number>>;
interface Stored {
  /** null: not asked yet; false: declined (asked again later). */
  enabled: boolean | null;
  id?: string;
  days: Record<string, DayCounts>;
  /** When the question was last answered «no», and how many times. */
  declinedAt?: string;
  declines?: number;
}

/** After the first «no» the question comes back in 3 months, after later ones every 12 months. */
const REASK_MONTHS = (declines: number) => (declines <= 1 ? 3 : 12);

/** How the app is licensed; only free exists so far (subscription / one-time purchase later). */
export type UsagePlan = 'free' | 'subscription' | 'onetime';
export const usagePlan = (): UsagePlan => 'free';

export const useUsage = create<Stored & { loaded: boolean; ask: boolean }>(() => ({ enabled: null, days: {}, loaded: false, ask: false }));

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function newId() {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 24; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function save() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const { enabled, id, days, declinedAt, declines } = useUsage.getState();
    AsyncStorage.setItem(KEY, JSON.stringify({ enabled, id, days, declinedAt, declines })).catch(() => {});
  }, 500);
}

function dueToAsk(s: Stored) {
  if (s.enabled === null) return true;
  if (s.enabled || !s.declinedAt) return false;
  const next = new Date(s.declinedAt);
  next.setMonth(next.getMonth() + REASK_MONTHS(s.declines ?? 1));
  return Date.now() >= next.getTime();
}

/** Loads the state. `onboarded`: the welcome screens are done (new users are asked right after them). */
export async function loadUsage(onboarded: boolean) {
  let s: Stored = { enabled: null, days: {} };
  try { const raw = await AsyncStorage.getItem(KEY); if (raw) s = { ...s, ...JSON.parse(raw) }; } catch {}
  useUsage.setState({ ...s, loaded: true, ask: onboarded && dueToAsk(s) });
  if (s.enabled) { track('app_open'); flushUsage(); }
}

/** Called when the welcome screens are finished: a new user gets the question now. */
export function askUsageAfterOnboarding() {
  const s = useUsage.getState();
  if (s.loaded && dueToAsk(s)) useUsage.setState({ ask: true });
}

/** Turns statistics on (with a new random number) or off (dropping the number and unsent counts). */
export function setUsageEnabled(on: boolean) {
  useUsage.setState(on
    ? { enabled: true, id: useUsage.getState().id ?? newId(), ask: false }
    : { enabled: false, id: undefined, days: {}, ask: false, declinedAt: new Date().toISOString(), declines: (useUsage.getState().declines ?? 0) + 1 });
  save();
  if (on) track('app_open');
}

/** Counts one use of a feature today. Does nothing unless statistics are on. */
export function track(counter: UsageCounter, by = 1) {
  const st = useUsage.getState();
  if (!st.enabled) return;
  const day = today();
  const counts = { ...(st.days[day] ?? {}) };
  counts[counter] = (counts[counter] ?? 0) + by;
  const days = { ...st.days, [day]: counts };
  // Without network for a long time: keep the last two months, not more.
  const keys = Object.keys(days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 62))) delete days[k];
  useUsage.setState({ days });
  save();
}

/** Counts a saved operation by the way it was entered. */
export function trackAdd(method: 'form' | 'voice' | 'line' | 'receipt' | 'step' | 'favorite' | 'copy' | 'refund', count = 1) {
  track(`add_${method}` as UsageCounter, count);
}

function platform() {
  if (Platform.OS !== 'web') return Platform.OS;
  return typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent) ? 'desktop' : 'web';
}

let flushing = false;
/** Sends the completed days (not today) and forgets them once the server has them. */
export async function flushUsage() {
  const st = useUsage.getState();
  if (!st.enabled || !st.id || flushing || !FIREBASE.apiKey || !FIREBASE.projectId) return;
  const now = today();
  const done = Object.keys(st.days).filter(d => d < now).sort();
  if (!done.length) return;
  flushing = true;
  try {
    const byMonth = new Map<string, string[]>();
    for (const d of done) byMonth.set(d.slice(0, 7), [...(byMonth.get(d.slice(0, 7)) ?? []), d]);
    const db = `projects/${FIREBASE.projectId}/databases/(default)/documents`;
    const writes = [...byMonth].map(([month, days]) => {
      const sum: Record<string, number> = {};
      for (const d of days) for (const [k, v] of Object.entries(st.days[d])) if ((USAGE_COUNTERS as readonly string[]).includes(k) && v) sum[k] = (sum[k] ?? 0) + v;
      return {
        update: {
          name: `${db}/usage/${st.id}_${month}`,
          fields: {
            month: { stringValue: month },
            platform: { stringValue: platform() },
            version: { stringValue: APP_VERSION.slice(0, 16) },
            lang: { stringValue: String(useSettingsStore.getState().settings.language ?? '').slice(0, 5) },
            plan: { stringValue: usagePlan() },
            lastDay: { stringValue: days[days.length - 1] },
          },
        },
        updateMask: { fieldPaths: ['month', 'platform', 'version', 'lang', 'plan', 'lastDay'] },
        updateTransforms: [
          { fieldPath: 'days', increment: { integerValue: String(days.length) } },
          ...Object.entries(sum).map(([k, v]) => ({ fieldPath: `c.${k}`, increment: { integerValue: String(Math.min(v, 100000)) } })),
        ],
      };
    });
    const res = await fetch(`https://firestore.googleapis.com/v1/${db}:commit?key=${FIREBASE.apiKey}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }),
    });
    if (res.ok) {
      const left = { ...useUsage.getState().days };
      for (const d of done) delete left[d];
      useUsage.setState({ days: left });
      save();
    }
  } catch {
    // No network: the days stay and go with the next attempt.
  } finally {
    flushing = false;
  }
}
