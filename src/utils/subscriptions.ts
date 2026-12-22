// Subscriptions: expenses with the same note charged at a regular interval. The app only suggests
// them («Похоже на подписку?»); the list holds what the user confirmed (settings.subscriptions).
import { addDays, addMonths, differenceInCalendarDays, startOfDay } from 'date-fns';
import { AppSettings, Subscription, Transaction } from '../types';
import { getCategoryById } from '../data/categories';
import { toMain } from './currency';
import { mandatoryCategoryIds } from './planning';
import { txDate } from './txIndex';
import { useSettingsStore } from '../store/useSettingsStore';

export type SubPeriod = Subscription['period'];
export const SUB_PERIODS: SubPeriod[] = ['weekly', 'monthly', 'quarterly', 'yearly'];

/** Days between two charges for each period, and how many charges it takes to suggest it. */
const PERIODS: { period: SubPeriod; min: number; max: number; charges: number }[] = [
  { period: 'weekly', min: 6, max: 8, charges: 4 },
  { period: 'monthly', min: 26, max: 35, charges: 3 },
  { period: 'quarterly', min: 85, max: 97, charges: 3 },
  { period: 'yearly', min: 355, max: 376, charges: 2 },
];
const PER_YEAR: Record<SubPeriod, number> = { weekly: 52, monthly: 12, quarterly: 4, yearly: 1 };
/** Text for each period (translated where it is shown). */
export const PERIOD_TEXT: Record<SubPeriod, string> = {
  weekly: 'раз в неделю', monthly: 'раз в месяц', quarterly: 'раз в квартал', yearly: 'раз в год',
};

const firstLine = (t: Transaction) => (t.note ?? '').split('\n')[0].trim();

/** What the charges of one subscription have in common: the words of the note, or without a note
 *  the category, the account and the amount. */
export function subscriptionKey(t: Transaction): string | null {
  if (t.type !== 'expense' || t.isRefund || !(t.amount > 0)) return null;
  const words = firstLine(t).toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\s]+/gu, ' ').split(/\s+/).filter(w => w.length > 1);
  return words.length ? `n:${words.join(' ')}` : `c:${t.categoryId}|${t.accountId}|${t.amount}`;
}

/** The charge in the currency it was made in: a price in dollars does not «rise» with the rate. */
const price = (t: Transaction, s: AppSettings) => (t.origAmount && t.origCurrency
  ? { amount: t.origAmount, currency: t.origCurrency }
  : { amount: t.amount, currency: t.currency ?? s.currency });

const next = (d: Date, p: SubPeriod) => (p === 'weekly' ? addDays(d, 7) : addMonths(d, p === 'monthly' ? 1 : p === 'quarterly' ? 3 : 12));

/** The subscription this charge belongs to, if the user has one. */
export function subscriptionOf(t: Transaction, s: AppSettings): Subscription | undefined {
  const key = subscriptionKey(t);
  return key ? s.subscriptions?.find(x => x.key === key) : undefined;
}

/** Marks the expense (and all alike) as a subscription, or takes the mark away. */
export function markSubscription(t: Transaction, period: SubPeriod | null) {
  const key = subscriptionKey(t);
  if (!key) return;
  const { settings, update } = useSettingsStore.getState();
  const list = settings.subscriptions ?? [];
  const old = list.find(x => x.key === key);
  if (!period) {
    if (old) update({ subscriptions: list.filter(x => x !== old), subscriptionsRejected: [...(settings.subscriptionsRejected ?? []).filter(k => k !== key), key] });
    return;
  }
  const name = old?.name ?? (firstLine(t) || getCategoryById(t.categoryId)?.name || '—');
  update({
    subscriptions: old ? list.map(x => (x === old ? { ...old, period } : x)) : [...list, { key, name, period }],
    subscriptionsRejected: (settings.subscriptionsRejected ?? []).filter(k => k !== key),
  });
}

let cache: { list: Transaction[]; groups: Map<string, Transaction[]> } | null = null;
/** Expenses by key, oldest first. */
function groupsOf(list: Transaction[]) {
  if (cache?.list === list) return cache.groups;
  const groups = new Map<string, Transaction[]>();
  for (const t of list) {
    const key = subscriptionKey(t);
    if (!key) continue;
    const g = groups.get(key);
    if (g) g.push(t); else groups.set(key, [t]);
  }
  for (const g of groups.values()) g.sort((a, b) => txDate(a).getTime() - txDate(b).getTime());
  cache = { list, groups };
  return groups;
}

export interface Candidate { key: string; name: string; period: SubPeriod; categoryId: string; amount: number; currency: string; charges: number }

/** The period of a group of charges, or null when they are not regular. */
function periodOf(charges: Transaction[], s: AppSettings, now: Date): SubPeriod | null {
  for (const p of PERIODS) {
    if (charges.length < p.charges) continue;
    const last = charges.slice(-Math.min(charges.length, p.charges + 1));
    // With one more charge than needed, all of them must fit: a habit of buying often does not.
    const fits = last.every((t, i) => {
      if (!i) return true;
      const days = differenceInCalendarDays(txDate(t), txDate(last[i - 1]));
      if (days < p.min || days > p.max) return false;
      const a = price(last[i - 1], s), b = price(t, s);
      if (a.currency !== b.currency) return true;
      const ratio = b.amount / a.amount;
      // Weekly shopping looks regular too: a weekly subscription costs the same every time.
      return p.period === 'weekly' ? Math.abs(ratio - 1) < 0.02 : ratio > 0.6 && ratio < 1.7;
    });
    if (!fits) continue;
    const since = differenceInCalendarDays(now, txDate(last[last.length - 1]));
    if (since <= p.max * 1.3) return p.period;
  }
  return null;
}

/** Regular expenses the user has not judged yet. Mandatory payments are planned elsewhere already. */
export function subscriptionCandidates(list: Transaction[], s: AppSettings, now = new Date()): Candidate[] {
  const known = new Set([...(s.subscriptions ?? []).map(x => x.key), ...(s.subscriptionsRejected ?? [])]);
  const mandatory = mandatoryCategoryIds();
  const out: Candidate[] = [];
  for (const [key, charges] of groupsOf(list)) {
    if (known.has(key) || charges.length < 2) continue;
    const last = charges[charges.length - 1];
    if (mandatory.has(last.categoryId)) continue;
    const period = periodOf(charges, s, now);
    if (!period) continue;
    out.push({
      key, period, categoryId: last.categoryId, charges: charges.length,
      name: firstLine(last) || getCategoryById(last.categoryId)?.name || '—', ...price(last, s),
    });
  }
  return out.sort((a, b) => toMain(b.amount, b.currency, s) * PER_YEAR[b.period] - toMain(a.amount, a.currency, s) * PER_YEAR[a.period]);
}

export interface SubscriptionState extends Subscription {
  categoryId?: string;
  /** The last charge, in its own currency. */
  amount: number;
  currency: string;
  last?: Date;
  next?: Date;
  /** Charged less before the last change of price. */
  before?: number;
  /** A year and a month of it in the main currency. */
  perMonth: number;
  perYear: number;
  /** No charge for a while after it was due: probably cancelled, left out of the totals. */
  stopped: boolean;
}

/** The confirmed subscriptions as they are now, the nearest charge first. */
export function subscriptionStates(list: Transaction[], s: AppSettings, now = new Date()): SubscriptionState[] {
  const groups = groupsOf(list);
  return (s.subscriptions ?? []).map((sub): SubscriptionState => {
    const charges = groups.get(sub.key) ?? [];
    const last = charges[charges.length - 1];
    if (!last) return { ...sub, amount: 0, currency: s.currency, perMonth: 0, perYear: 0, stopped: true };
    const p = price(last, s);
    const due = next(startOfDay(txDate(last)), sub.period);
    const late = differenceInCalendarDays(startOfDay(now), due);
    const stopped = late > (sub.period === 'weekly' ? 4 : 15);
    // The price before the current one, when the current one is higher.
    let before: number | undefined;
    for (let i = charges.length - 2; i >= 0; i--) {
      const x = price(charges[i], s);
      if (x.currency !== p.currency) break;
      if (Math.abs(x.amount / p.amount - 1) < 0.01) continue;
      if (x.amount < p.amount) before = x.amount;
      break;
    }
    const perYear = stopped ? 0 : toMain(p.amount, p.currency, s) * PER_YEAR[sub.period];
    return { ...sub, ...p, categoryId: last.categoryId, last: txDate(last), next: due, before, perYear, perMonth: perYear / 12, stopped };
  }).sort((a, b) => Number(a.stopped) - Number(b.stopped) || (a.next?.getTime() ?? 0) - (b.next?.getTime() ?? 0));
}

export const subscriptionTotals = (states: SubscriptionState[]) => ({
  month: states.reduce((n, x) => n + x.perMonth, 0),
  year: states.reduce((n, x) => n + x.perYear, 0),
  active: states.filter(x => !x.stopped).length,
});
