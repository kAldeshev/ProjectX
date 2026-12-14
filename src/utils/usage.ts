// Anonymous usage statistics — only with the user's consent (asked once; Settings → «Анонимная
// статистика» turns it on or off).
//
// What is counted: how many times a feature was used — which way an operation was entered, the AI
// helpers, the budget screen. Never amounts, texts, notes, category or account names, AI questions,
// e-mail or any account. The counts of each day are kept on the device; completed days are sent once
// a day as one record per month:
//
//   usage/{user_id}_{YYYY-MM}   { month, platform, version, lang, plan, lastDay, days, expireAt, c: { <counter>: n } }
//
// user_id is this app's own random identifier, made on the device when statistics are turned on and
// never shown. It is not linked to the person, the phone, a Google account or any advertising id, and
// nothing else (no Firebase Analytics, no ad SDK) is involved. The id stays when statistics are turned
// off (only sending stops), so turning them on again continues under it. Records carry expireAt so the
// server removes them after 25 months (a TTL policy on that field in the Firebase console). The server
// rules (firebase/firestore.rules) accept only these fields and counters; nobody can read records from the app.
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
  /** Our own random user_id (not shown anywhere). */
  userId?: string;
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

/** 24 random characters from the system's secure generator when there is one. */
function newUserId() {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(24);
  const c: any = (globalThis as any).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  let s = '';
  for (const b of bytes) s += abc[b % abc.length];
  return s;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function save() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const { enabled, userId, days, declinedAt, declines } = useUsage.getState();
    AsyncStorage.setItem(KEY, JSON.stringify({ enabled, userId, days, declinedAt, declines })).catch(() => {});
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
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) { const j = JSON.parse(raw); s = { ...s, ...j, userId: j.userId ?? j.id }; delete (s as any).id; }
  } catch {}
  useUsage.setState({ ...s, loaded: true, ask: onboarded && dueToAsk(s) });
  if (s.enabled) { track('app_open'); flushUsage(); }
}

/** Called when the welcome screens are finished: a new user gets the question now. */
export function askUsageAfterOnboarding() {
  const s = useUsage.getState();
  if (s.loaded && dueToAsk(s)) useUsage.setState({ ask: true });
}

/**
 * Turns statistics on or off. The user_id is made once and kept when statistics are turned off;
 * off only stops sending and drops the counts not sent yet.
 */
export function setUsageEnabled(on: boolean) {
  const st = useUsage.getState();
  useUsage.setState(on
    ? { enabled: true, userId: st.userId ?? newUserId(), ask: false }
    : { enabled: false, days: {}, ask: false, declinedAt: new Date().toISOString(), declines: (st.declines ?? 0) + 1 });
  save();
  if (on) track('app_open');
}

/** The server deletes a month's record 25 months after the month began (Firestore TTL on expireAt). */
function expireAt(month: string) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + 25, 1)).toISOString();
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
  if (!st.enabled || !st.userId || flushing || !FIREBASE.apiKey || !FIREBASE.projectId) return;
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
          name: `${db}/usage/${st.userId}_${month}`,
          fields: {
            month: { stringValue: month },
            platform: { stringValue: platform() },
            version: { stringValue: APP_VERSION.slice(0, 16) },
            lang: { stringValue: String(useSettingsStore.getState().settings.language ?? '').slice(0, 5) },
            plan: { stringValue: usagePlan() },
            lastDay: { stringValue: days[days.length - 1] },
            expireAt: { timestampValue: expireAt(month) },
          },
        },
        updateMask: { fieldPaths: ['month', 'platform', 'version', 'lang', 'plan', 'lastDay', 'expireAt'] },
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
