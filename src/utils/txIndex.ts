// Operations by month, worked out once per list. Charts ask for the same months many times, and
// parsing every operation's date for each of them made «Аналитика» slow to open. Operations are
// never changed in place (the store makes new objects), so what is remembered here stays right.
import { Transaction } from '../types';
import { parseISO } from './dateUtils';

const dates = new WeakMap<Transaction, Date>();
const months = new WeakMap<Transaction[], Map<number, Transaction[]>>();

const monthKey = (d: Date) => d.getFullYear() * 12 + d.getMonth();

/** The operation's date, parsed once. Do not change the returned object. */
export function txDate(t: Transaction): Date {
  let d = dates.get(t);
  if (!d) { d = parseISO(t.date); dates.set(t, d); }
  return d;
}

/** The operations of the month `date` is in, in the order of the list. */
export function monthTransactions(list: Transaction[], date: Date): Transaction[] {
  let byMonth = months.get(list);
  if (!byMonth) {
    byMonth = new Map();
    for (const t of list) {
      const key = monthKey(txDate(t));
      const bucket = byMonth.get(key);
      if (bucket) bucket.push(t); else byMonth.set(key, [t]);
    }
    months.set(list, byMonth);
  }
  return byMonth.get(monthKey(date)) ?? [];
}
