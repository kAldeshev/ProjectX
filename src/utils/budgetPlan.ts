// Budgets by month. A budget made in the app has one limit for every month. A budget plan loaded
// from the Excel budget builder can set a different amount for each month: those amounts win for
// their months, and the plain limit is used for the others.
import { Budget } from '../types';

export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** The budget's limit in the month of `date`. */
export function budgetLimit(b: Budget, date: Date): number {
  if (b.period !== 'monthly') return b.limit;
  const v = b.months?.[monthKey(date)];
  return typeof v === 'number' ? v : b.limit;
}

/** Whether the budget has anything for the month (a budget loaded only for other months is skipped). */
export const budgetActive = (b: Budget, date: Date) => budgetLimit(b, date) > 0;

/** Whether the month's amount comes from the plan by months. */
export const fromPlan = (b: Budget, date: Date) => b.period === 'monthly' && typeof b.months?.[monthKey(date)] === 'number';
