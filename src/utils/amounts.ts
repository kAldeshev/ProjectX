import { Transaction } from '../types';

/**
 * How much an operation adds to the total of its type. A refund is an expense in the
 * category of the purchase it gives money back for, so it lowers that category's
 * spending instead of inflating income: it counts as a negative expense.
 */
export function signedAmount(t: Pick<Transaction, 'amount' | 'isRefund'>): number {
  return t.isRefund ? -t.amount : t.amount;
}
