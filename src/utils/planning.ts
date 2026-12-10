import { budgetLimit } from './budgetPlan';
import { toMain } from './currency';
import { Account, AppSettings, Budget, Transaction } from '../types';
import { getCategoryById, isIncomeCategory } from '../data/categories';
import { tr } from '../i18n';
import { signedAmount } from './amounts';

/**
 * The month at a glance: how much of the limit is left, what still has to be paid before
 * the next income, how much is free to spend until then, and where the month is heading.
 * Everything is computed from the user's own data; nothing here is stored.
 */

const DAY = 86_400_000;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** The day `day` of a month, moved to the month's last day when the month is shorter. */
export function dueDate(year: number, month: number, day: number): Date {
  return new Date(year, month, Math.min(day, daysInMonth(year, month)));
}

/** The first income day after today, or null when no income days are set. */
export function nextIncomeDate(incomeDays: number[] | undefined, today: Date): Date | null {
  const days = [...new Set((incomeDays ?? []).filter(d => d >= 1 && d <= 31))].sort((a, b) => a - b);
  if (!days.length) return null;
  const t0 = startOfDay(today).getTime();
  for (let k = 0; k < 2; k++) {
    const y = today.getFullYear();
    const m = today.getMonth() + k;
    for (const d of days) {
      const date = dueDate(y, m, d);
      if (date.getTime() > t0) return date;
    }
  }
  return null;
}

/** Whether the operation belongs to the category or one of its subcategories. */
function inCategory(t: Transaction, categoryId: string) {
  return t.categoryId === categoryId || getCategoryById(t.categoryId)?.parentId === categoryId;
}

/** Spending in a category (with subcategories) between two dates, refunds netted out. */
export function categorySpent(transactions: Transaction[], categoryId: string, start: Date, end: Date): number {
  const a = start.getTime();
  const b = end.getTime();
  let sum = 0;
  for (const t of transactions) {
    if (t.type !== 'expense' || !inCategory(t, categoryId)) continue;
    const d = new Date(t.date).getTime();
    if (d >= a && d <= b) sum += signedAmount(t);
  }
  return sum;
}

/** Money that is at hand to spend: cash and cards counted in the total, without savings or debts. */
export function liquidBalance(accounts: Account[]): number {
  return accounts
    .filter(a => a.assetType === 'asset' && a.includeInTotal && (a.type === 'cash' || a.type === 'card' || a.type === 'other'))
    .reduce((s, a) => s + toMain(a.balance, a.currency), 0);
}

export interface UpcomingPayment {
  budget: Budget;
  name: string;
  date: Date;
  /** What is still unpaid of it. */
  amount: number;
  overdue: boolean;
}

/**
 * Mandatory monthly payments still to make from today up to (not including) `until`.
 * In the current month what was already spent in the category counts as paid; a payment
 * whose day has passed but which is still unpaid is shown as overdue, due today.
 */
export function upcomingMandatory(budgets: Budget[], transactions: Transaction[], today: Date, until: Date): UpcomingPayment[] {
  const t0 = startOfDay(today);
  const out: UpcomingPayment[] = [];
  const mandatory = budgets.filter(b => b.mandatory && b.period === 'monthly' && !isIncomeCategory(b.categoryId));
  for (let k = 0; ; k++) {
    const y = t0.getFullYear();
    const m = t0.getMonth() + k;
    const monthStart = new Date(y, m, 1);
    if (monthStart >= until) break;
    const monthEnd = new Date(y, m + 1, 0, 23, 59, 59, 999);
    for (const b of mandatory) {
      const day = b.dueDay ?? daysInMonth(monthStart.getFullYear(), monthStart.getMonth());
      let date = dueDate(monthStart.getFullYear(), monthStart.getMonth(), day);
      const overdue = date < t0;
      if (overdue) {
        if (k > 0) continue;
        date = t0;
      }
      if (date >= until) continue;
      const paid = Math.max(0, categorySpent(transactions, b.categoryId, monthStart, monthEnd));
      const amount = budgetLimit(b, monthStart) - paid;
      if (amount <= 0.5) continue;
      out.push({ budget: b, name: getCategoryById(b.categoryId)?.name ?? tr('Платёж'), date, amount, overdue });
    }
    if (k > 12) break;
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** The month's total limit: the one set by hand, otherwise the budgets added up. */
export function monthlyLimit(settings: AppSettings, budgets: Budget[], date = new Date()): number {
  if (settings.monthlyLimit && settings.monthlyLimit > 0) return settings.monthlyLimit;
  // Only spending budgets make up the limit; income budgets are a plan of what comes in.
  return budgets.filter(b => !isIncomeCategory(b.categoryId)).reduce((s, b) => s + (b.period === 'yearly' ? b.limit / 12 : budgetLimit(b, date)), 0);
}

/** Categories (and their subcategories) of the mandatory payments. */
export function mandatoryCategoryIds(budgets: Budget[]): Set<string> {
  return new Set(budgets.filter(b => b.mandatory && !isIncomeCategory(b.categoryId)).map(b => b.categoryId));
}

export function isMandatoryTx(t: Transaction, ids: Set<string>) {
  if (ids.has(t.categoryId)) return true;
  const parent = getCategoryById(t.categoryId)?.parentId;
  return !!parent && ids.has(parent);
}

export interface MonthOverview {
  limit: number;
  spent: number;
  limitLeft: number;
  nextIncome: Date | null;
  /** The date «free money» is counted up to: the next income, or the month's end. */
  until: Date;
  upcoming: UpcomingPayment[];
  upcomingTotal: number;
  liquid: number;
  freeUntilIncome: number;
  daysUntil: number;
  perDay: number;
  forecast: {
    /** What the month's spending will come to at the current pace, mandatory payments included. */
    spend: number;
    /** Money at hand at the month's end: the pace and the rest of the mandatory payments taken off, expected income added. */
    balance: number;
    /** What will be left of the limit at the month's end (negative: over the limit). */
    limitLeft: number;
    remainingMandatory: number;
    expectedIncome: number;
    /** The day the balance forecast is for (the month's end, or a date after it — see settings.forecastTo). */
    until: Date;
  };
}

/** The date the balance forecast runs to. */
export function forecastHorizon(settings: AppSettings, today: Date): Date {
  const y = today.getFullYear(), m = today.getMonth();
  const monthEnd = new Date(y, m + 1, 0, 23, 59, 59, 999);
  if (settings.forecastTo === 'day') {
    return new Date(y, m + 1, Math.min(28, Math.max(1, settings.forecastDay ?? 10)), 0, 0, 0, 0);
  }
  if (settings.forecastTo === 'income') {
    const next = nextIncomeDate(settings.incomeDays, monthEnd);
    if (next) return startOfDay(next);
  }
  return monthEnd;
}

export function monthOverview(
  settings: AppSettings, budgets: Budget[], transactions: Transaction[], accounts: Account[], today = new Date(),
): MonthOverview {
  const y = today.getFullYear();
  const m = today.getMonth();
  const monthStart = new Date(y, m, 1);
  const monthEnd = new Date(y, m + 1, 0, 23, 59, 59, 999);
  const nextMonth = new Date(y, m + 1, 1);
  const dim = daysInMonth(y, m);

  const monthTx = transactions.filter(t => {
    const d = new Date(t.date);
    return t.type === 'expense' && d >= monthStart && d <= monthEnd;
  });
  const spent = monthTx.reduce((s, t) => s + signedAmount(t), 0);
  const limit = monthlyLimit(settings, budgets, today);

  const nextIncome = nextIncomeDate(settings.incomeDays, today);
  const until = nextIncome ?? nextMonth;
  const upcoming = upcomingMandatory(budgets, transactions, today, until);
  const upcomingTotal = upcoming.reduce((s, p) => s + p.amount, 0);
  const liquid = liquidBalance(accounts);
  const freeUntilIncome = liquid - upcomingTotal;
  const daysUntil = Math.max(1, Math.ceil((until.getTime() - startOfDay(today).getTime()) / DAY));

  // The forecast takes the pace of everyday (not mandatory) spending so far and carries it
  // on to the month's end; mandatory payments are added as they are, not by pace.
  const ids = mandatoryCategoryIds(budgets);
  const variableSpent = monthTx.filter(t => !isMandatoryTx(t, ids)).reduce((s, t) => s + signedAmount(t), 0);
  const daysPassed = today.getDate();
  const daysLeft = dim - daysPassed;
  const pace = Math.max(0, variableSpent / daysPassed);
  const remainingMandatory = upcomingMandatory(budgets, transactions, today, nextMonth).reduce((s, p) => s + p.amount, 0);
  const incomeLeft = (settings.incomeDays ?? []).filter(d => {
    const date = dueDate(y, m, d);
    return date > startOfDay(today) && date <= monthEnd;
  }).length;
  const forecastSpend = spent + remainingMandatory + pace * daysLeft;

  // The balance forecast may run past the month's end (to the first income or a chosen day):
  // everyday spending at the same pace, mandatory payments and income up to that day (income on that day not yet).
  const horizon = forecastHorizon(settings, today);
  const beyond = horizon.getTime() > monthEnd.getTime();
  const horizonDays = beyond ? Math.max(0, Math.round((startOfDay(horizon).getTime() - startOfDay(today).getTime()) / DAY)) : daysLeft;
  const mandatoryToHorizon = beyond
    ? upcomingMandatory(budgets, transactions, today, horizon).reduce((s, p) => s + p.amount, 0)
    : remainingMandatory;
  let incomesToHorizon = incomeLeft;
  if (beyond) {
    incomesToHorizon = 0;
    for (let k = 0; k <= 2; k++) {
      for (const d of settings.incomeDays ?? []) {
        const date = dueDate(y, m + k, d);
        if (date > startOfDay(today) && date < startOfDay(horizon)) incomesToHorizon++;
      }
    }
  }
  const expectedIncome = (settings.incomeAmount ?? 0) * incomesToHorizon;

  return {
    limit, spent, limitLeft: limit - spent,
    nextIncome, until, upcoming, upcomingTotal, liquid, freeUntilIncome,
    daysUntil, perDay: freeUntilIncome / daysUntil,
    forecast: {
      spend: forecastSpend,
      balance: liquid - mandatoryToHorizon - pace * horizonDays + expectedIncome,
      limitLeft: limit - forecastSpend,
      remainingMandatory: mandatoryToHorizon,
      expectedIncome,
      until: beyond ? horizon : monthEnd,
    },
  };
}

export interface MonthAnalytics {
  expense: number;
  prevExpense: number;
  /** Change against the previous month, % (null when that month had no spending). */
  vsPrev: number | null;
  /** Average spending of the previous six months that had any (same days of the month while it runs). */
  avg6: number;
  vsAvg6: number | null;
  avgDaily: number;
  mandatory: number;
  variable: number;
}

/** Spending of a month compared with the month before and the average of the six before it. */
export function monthAnalytics(transactions: Transaction[], budgets: Budget[], month: Date, today = new Date()): MonthAnalytics {
  const y = month.getFullYear();
  const m = month.getMonth();
  const isCurrent = y === today.getFullYear() && m === today.getMonth();
  const days = isCurrent ? today.getDate() : daysInMonth(y, m);
  // While the month is still going, it is compared with the same days of earlier months
  // (1st to today's date), not with whole months, so the comparison is fair mid-month.
  const monthExpense = (k: number) => {
    const s = new Date(y, m - k, 1);
    const lastDay = isCurrent ? Math.min(days, daysInMonth(s.getFullYear(), s.getMonth())) : daysInMonth(s.getFullYear(), s.getMonth());
    const e = new Date(s.getFullYear(), s.getMonth(), lastDay, 23, 59, 59, 999);
    return transactions
      .filter(t => t.type === 'expense' && new Date(t.date) >= s && new Date(t.date) <= e)
      .reduce((sum, t) => sum + signedAmount(t), 0);
  };
  const expense = monthExpense(0);
  const prevExpense = monthExpense(1);
  const prev6 = [1, 2, 3, 4, 5, 6].map(monthExpense).filter(v => v > 0);
  const avg6 = prev6.length ? prev6.reduce((a, b) => a + b, 0) / prev6.length : 0;
  const pct = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : null);

  const ids = mandatoryCategoryIds(budgets);
  const s = new Date(y, m, 1);
  const e = new Date(y, m + 1, 0, 23, 59, 59, 999);
  let mandatory = 0;
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    const d = new Date(t.date);
    if (d < s || d > e) continue;
    if (isMandatoryTx(t, ids)) mandatory += signedAmount(t);
  }
  return {
    expense, prevExpense, vsPrev: pct(expense, prevExpense), avg6, vsAvg6: pct(expense, avg6),
    avgDaily: expense / Math.max(1, days), mandatory, variable: expense - mandatory,
  };
}
