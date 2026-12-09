import { Account, Transaction } from '../types';
import { signedAmount } from './amounts';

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
function effectOn(t: Transaction, accountId: string): number {
  if (t.type === 'transfer') {
    if (t.accountId === accountId) return -t.amount;
    if (t.toAccountId === accountId) return t.amount;
    return 0;
  }
  if (t.accountId !== accountId) return 0;
  return t.type === 'income' ? t.amount : -signedAmount(t);
}

export interface PersonDebt {
  person: string;
  /** Positive: the person owes the user; negative: the user owes the person. */
  balance: number;
  count: number;
  lastDate: string;
}

/** Same person written a little differently («Иван», «иван ») counts as one. */
export const personKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

export function debtsByPerson(transactions: Transaction[], accounts: Account[]): PersonDebt[] {
  const debtIds = accounts.filter(isDebtAccount).map(a => a.id);
  if (!debtIds.length) return [];
  const map = new Map<string, PersonDebt>();
  for (const t of transactions) {
    if (!t.person?.trim()) continue;
    const effect = debtIds.reduce((s, id) => s + effectOn(t, id), 0);
    if (!effect) continue;
    const key = personKey(t.person);
    const prev = map.get(key);
    if (prev) {
      prev.balance += effect;
      prev.count += 1;
      if (t.date > prev.lastDate) prev.lastDate = t.date;
    } else {
      map.set(key, { person: t.person.trim(), balance: effect, count: 1, lastDate: t.date });
    }
  }
  return [...map.values()].sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
}

/** The person's operations on debt accounts, newest first. */
export function personOperations(transactions: Transaction[], accounts: Account[], person: string): Transaction[] {
  const debtIds = new Set(accounts.filter(isDebtAccount).map(a => a.id));
  const key = personKey(person);
  return transactions
    .filter(t => t.person && personKey(t.person) === key && (debtIds.has(t.accountId) || (!!t.toAccountId && debtIds.has(t.toAccountId))))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Names already used, for suggestions while typing. */
export function knownPeople(transactions: Transaction[]): string[] {
  const seen = new Map<string, string>();
  for (const t of transactions) if (t.person?.trim()) seen.set(personKey(t.person), t.person.trim());
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'ru'));
}
