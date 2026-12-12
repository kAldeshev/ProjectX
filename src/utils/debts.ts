import { Account, Transaction } from '../types';
import { rawSignedAmount } from './amounts';

/**
 * Debts between the user and other people, kept on «Долг» accounts. Each operation on such
 * an account names the person; the account's movements per person add up to who owes whom:
 *   lent to someone (card → Долг)        +  they owe me
 *   got it back (Долг → card)            −
 *   borrowed from someone (Долг → card)  −  I owe them
 *   paid it back (card → Долг)           +
 */

/** An account of type «Долг», or one the user named so before the type existed. */
export function isDebtAccount(a?: Account | null): boolean {
  return !!a && (a.type === 'debt' || /долг/i.test(a.name));
}

/** How the operation changes the balance of the account `accountId`. */
/** How an operation moves one account's balance, in that account's currency (a transfer counts in or out). */
export function effectOn(t: Transaction, accountId: string): number {
  if (t.type === 'transfer') {
    if (t.accountId === accountId) return -t.amount;
    if (t.toAccountId === accountId) return t.toAmount ?? t.amount;
    return 0;
  }
  if (t.accountId !== accountId) return 0;
  if (t.type === 'adjustment') return t.amount;
  return t.type === 'income' ? t.amount : -rawSignedAmount(t);
}

export interface PersonDebt {
  /** '' for the «Без имени» row: what the debt accounts hold that no person accounts for. */
  person: string;
  /** Positive: the person owes the user; negative: the user owes the person. */
  balance: number;
  count: number;
  lastDate: string;
  /** The «Без имени» row only: the opening balances of the debt accounts, which it includes. */
  opening?: number;
}

/** Same person written a little differently («Иван», «иван ») counts as one. */
export const personKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Who owes whom. Operations saved without a name and the balances the debt accounts were
 * opened with go to a «Без имени» row (person ''), so the rows add up to the accounts.
 */
export function debtsByPerson(transactions: Transaction[], accounts: Account[]): PersonDebt[] {
  const debt = accounts.filter(isDebtAccount);
  if (!debt.length) return [];
  const debtIds = new Set(debt.map(a => a.id));
  // The «Без имени» row takes only accounts of type «Долг»: one matched by name alone may be
  // a bank loan, and its payments are not debts between people.
  const typed = debt.filter(a => a.type === 'debt');
  const { toMain } = require('./currency');
  // A liability's opening balance is what the user owes, whatever sign it was typed with.
  const opening = typed.reduce((s, a) => {
    const o = a.openingBalance ?? 0;
    return s + toMain(a.assetType === 'liability' ? -Math.abs(o) : o, a.currency);
  }, 0);
  const unnamed: PersonDebt = { person: '', balance: opening, count: 0, lastDate: '', opening };
  const map = new Map<string, PersonDebt>([['', unnamed]]);
  for (const t of transactions) {
    if (!debtIds.has(t.accountId) && !(t.toAccountId && debtIds.has(t.toAccountId))) continue;
    const key = personKey(t.person ?? '');
    const effect = (key ? debt : typed).reduce((s, a) => s + effectOn(t, a.id), 0);
    if (!effect) continue;
    const prev = map.get(key);
    if (prev) {
      prev.balance += effect;
      prev.count += 1;
      if (t.date > prev.lastDate) prev.lastDate = t.date;
    } else {
      map.set(key, { person: t.person!.trim(), balance: effect, count: 1, lastDate: t.date });
    }
  }
  return [...map.values()].sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
}

/** The person's operations on debt accounts, newest first. An empty name gives the operations saved without one. */
export function personOperations(transactions: Transaction[], accounts: Account[], person: string): Transaction[] {
  const debtIds = new Set(accounts.filter(isDebtAccount).map(a => a.id));
  const key = personKey(person);
  return transactions
    .filter(t => (key ? !!t.person && personKey(t.person) === key : !t.person?.trim())
      && (debtIds.has(t.accountId) || (!!t.toAccountId && debtIds.has(t.toAccountId))))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Names already used, for suggestions while typing. */
export function knownPeople(transactions: Transaction[]): string[] {
  const seen = new Map<string, string>();
  for (const t of transactions) if (t.person?.trim()) seen.set(personKey(t.person), t.person.trim());
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'ru'));
}

export interface DebtReturnStats {
  /** Average days until people give back what the user lent them (weighted by amount). */
  theyReturnDays: number | null;
  /** Average days until the user gives back what they borrowed. */
  iReturnDays: number | null;
  people: { person: string; days: number; lent: boolean }[];
}

/** How quickly debts are returned, for people with debt operations since `since`.
 *  Each return is matched to the oldest open debt of that person (first in, first out). */
export function debtReturnStats(transactions: Transaction[], accounts: Account[], since: Date): DebtReturnStats {
  const debtIds = accounts.filter(isDebtAccount).map(a => a.id);
  const sinceKey = since.toISOString();
  const byPerson = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (!t.person?.trim()) continue;
    const key = personKey(t.person);
    if (!byPerson.has(key)) byPerson.set(key, []);
    byPerson.get(key)!.push(t);
  }
  const total = { they: { w: 0, d: 0 }, me: { w: 0, d: 0 } };
  const people: DebtReturnStats['people'] = [];
  for (const list of byPerson.values()) {
    const ops = list.map(t => ({ t, e: debtIds.reduce((s, id) => s + effectOn(t, id), 0) })).filter(x => x.e);
    if (!ops.some(x => x.t.date >= sinceKey)) continue;
    ops.sort((a, b) => a.t.date.localeCompare(b.t.date));
    const queue: { amt: number; date: number; sign: number }[] = [];
    const acc = { they: { w: 0, d: 0 }, me: { w: 0, d: 0 } };
    for (const { t, e } of ops) {
      const sign = Math.sign(e);
      const at = Date.parse(t.date);
      let rem = Math.abs(e);
      while (rem > 0 && queue.length && queue[0].sign !== sign) {
        const q = queue[0];
        const take = Math.min(q.amt, rem);
        const days = Math.max(0, (at - q.date) / 86400000);
        const bucket = q.sign > 0 ? acc.they : acc.me;
        bucket.w += take; bucket.d += take * days;
        q.amt -= take; rem -= take;
        if (q.amt <= 0.005) queue.shift();
      }
      if (rem > 0.005) queue.push({ amt: rem, date: at, sign });
    }
    const person = list[0].person!.trim();
    for (const k of ['they', 'me'] as const) {
      if (!acc[k].w) continue;
      total[k].w += acc[k].w; total[k].d += acc[k].d;
      people.push({ person, days: acc[k].d / acc[k].w, lent: k === 'they' });
    }
  }
  return {
    theyReturnDays: total.they.w ? total.they.d / total.they.w : null,
    iReturnDays: total.me.w ? total.me.d / total.me.w : null,
    people: people.sort((a, b) => b.days - a.days),
  };
}
