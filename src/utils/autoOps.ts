import { Transaction } from '../types';
import { tr } from '../i18n';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { getTombstones } from '../store/syncMeta';

/**
 * Auto-operations: an operation with a repeat period (usually one of the favourites) is a
 * template, and a copy of it is recorded on each due date. Copies are made when the app
 * opens or comes back to the foreground, for every due date up to today.
 *
 * A copy's id is made of the template's id and the date, so the phone and the computer
 * create the very same record and sync does not double it; a copy the user deleted stays
 * deleted. Changing the template (amount, period) changes only the copies still to come.
 */

type Period = NonNullable<Transaction['recurring']>;

const PERIOD_LABELS: Record<Period, string> = {
  none: 'Нет', daily: 'Каждый день', weekly: 'Каждую неделю', monthly: 'Каждый месяц', yearly: 'Каждый год',
};
export const periodLabel = (p?: Transaction['recurring']) => tr(PERIOD_LABELS[p ?? 'none']);

const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** The k-th date of the schedule that starts at `anchor` (k = 0 is the anchor itself). */
function occurrence(anchor: Date, period: Period, k: number): Date {
  const y = anchor.getFullYear();
  const m = anchor.getMonth();
  const d = anchor.getDate();
  const keepTime = (date: Date) => {
    date.setHours(anchor.getHours(), anchor.getMinutes(), anchor.getSeconds(), 0);
    return date;
  };
  switch (period) {
    case 'daily': return keepTime(new Date(y, m, d + k));
    case 'weekly': return keepTime(new Date(y, m, d + 7 * k));
    // The 31st falls on the last day of shorter months and comes back to the 31st after.
    case 'monthly': { const mm = m + k; const yy = y + Math.floor(mm / 12); const mo = ((mm % 12) + 12) % 12; return keepTime(new Date(yy, mo, Math.min(d, daysInMonth(yy, mo)))); }
    case 'yearly': return keepTime(new Date(y + k, m, Math.min(d, daysInMonth(y + k, m))));
    default: return anchor;
  }
}

/** The first date of the schedule (anchored at `anchor`) that comes after `after`. */
export function nextOccurrenceAfter(anchor: Date, period: Period, after: Date): Date {
  for (let k = 1; k < 5000; k++) {
    const date = occurrence(anchor, period, k);
    if (date > after) return date;
  }
  return occurrence(anchor, period, 1);
}

const dayKey = (d: Date) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

/** Records every copy that is due by today. Safe to call as often as needed. */
export function runAutoOperations(now = new Date()): number {
  const { transactions, applyAutoOperations } = useTransactionsStore.getState();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const ids = new Set(transactions.map(t => t.id));
  const deleted = getTombstones().transactions ?? {};
  const created: Transaction[] = [];
  const nextDates: Record<string, string> = {};

  for (const tpl of transactions) {
    const period = tpl.recurring;
    if (!period || period === 'none' || tpl.autoFrom) continue;
    const anchor = new Date(tpl.date);
    let next = tpl.recurringNext ? new Date(tpl.recurringNext) : nextOccurrenceAfter(anchor, period, anchor);
    let moved = false;
    for (let guard = 0; next <= endOfToday && guard < 400; guard++) {
      const id = `auto_${tpl.id}_${dayKey(next)}`;
      if (!ids.has(id) && !deleted[id]) {
        const { recurringNext: _n, isFavorite: _f, updatedAt: _u, ...rest } = tpl;
        created.push({
          ...rest, id, date: next.toISOString(), recurring: 'none', autoFrom: tpl.id,
          createdAt: new Date().toISOString(), photoUri: undefined,
        });
        ids.add(id);
      }
      next = nextOccurrenceAfter(anchor, period, next);
      moved = true;
    }
    if (moved || !tpl.recurringNext) nextDates[tpl.id] = next.toISOString();
  }
  if (created.length || Object.keys(nextDates).length) applyAutoOperations(created, nextDates);
  return created.length;
}
