import { Transaction } from '../types';

/**
 * How much an operation adds to the total of its type. A refund is an expense in the
 * category of the purchase it gives money back for, so it lowers that category's
 * spending instead of inflating income: it counts as a negative expense.
 */
export function signedAmount(t: Pick<Transaction, 'amount' | 'isRefund' | 'currency'>): number {
  const a = t.isRefund ? -t.amount : t.amount;
  // Operations on an account in another currency count in the main currency.
  if (!t.currency) return a;
  const { toMain } = require('./currency');
  return toMain(a, t.currency);
}

/** The same in the account's own currency, for its balance. */
export function rawSignedAmount(t: Pick<Transaction, 'amount' | 'isRefund'>): number {
  return t.isRefund ? -t.amount : t.amount;
}
