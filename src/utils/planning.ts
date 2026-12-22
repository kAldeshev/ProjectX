import { budgetLimit } from './budgetPlan';
import { toMain } from './currency';
import { Account, AppSettings, Budget, BudgetMode, Category, Transaction } from '../types';
import { getCategoryById, getExpenseCategories, isIncomeCategory, inCategory } from '../data/categories';
import { tr } from '../i18n';
import { signedAmount } from './amounts';
import { monthTransactions, txDate } from './txIndex';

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

/** How spending is planned; a total limit unless chosen otherwise. */
export const budgetMode = (s: AppSettings): BudgetMode => s.budgetMode ?? 'limit';

/** The budgets in use. In the «total limit» mode category budgets are set aside: kept, but not shown or counted. */
export const activeBudgets = (s: AppSettings, budgets: Budget[]): Budget[] => (budgetMode(s) === 'limit' ? [] : budgets);

/** Spending categories marked as a mandatory payment (an amount is required with the mark). */
export function mandatoryCategories(): Category[] {
  return getExpenseCategories().filter(c => c.mandatory && (c.mandatoryAmount ?? 0) > 0);
}

export interface UpcomingPayment {
  category: Category;
  name: string;
  date: Date;
  /** What is still unpaid of it. */
  amount: number;
  overdue: boolean;
}

/**
 * Mandatory monthly payments still to make from today up to (not including) `until`.
 * Only operations in the payment's own category (or, for a parent, its subcategories) count as paid.
 * Until the due day the rest of the amount is still expected (a bill paid in parts); once the
 * day has passed, what was actually paid closes it. A payment still unpaid after its day is
 * shown as overdue, due today.
 */
export function upcomingMandatory(transactions: Transaction[], today: Date, until: Date): UpcomingPayment[] {
  const t0 = startOfDay(today);
  const out: UpcomingPayment[] = [];
  const mandatory = mandatoryCategories();
  for (let k = 0; ; k++) {
    const y = t0.getFullYear();
    const m = t0.getMonth() + k;
    const monthStart = new Date(y, m, 1);
    if (monthStart >= until) break;
    const monthEnd = new Date(y, m + 1, 0, 23, 59, 59, 999);
    for (const c of mandatory) {
      const day = c.mandatoryDay ?? daysInMonth(monthStart.getFullYear(), monthStart.getMonth());
      let date = dueDate(monthStart.getFullYear(), monthStart.getMonth(), day);
      const overdue = date < t0;
      if (overdue) {
        if (k > 0) continue;
        date = t0;
      }
      if (date >= until) continue;
      const paid = Math.max(0, categorySpent(transactions, c.id, monthStart, monthEnd));
      const planned = c.mandatoryAmount ?? 0;
      // After the due day an actual payment, of whatever size, closes it.
      const amount = overdue && paid > 0 ? 0 : planned - paid;
      if (amount <= 0.5) continue;
      out.push({ category: c, name: c.name || tr('Платёж'), date, amount, overdue });
    }
    if (k > 12) break;
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export interface LimitAllocation {
  /** Monthly spending budgets of categories. */
  budgets: number;
  /** Mandatory payments not already inside a budget (of their category or its parent). */
  mandatory: number;
  total: number;
}

/**
 * What is set aside of the month's limit: monthly spending budgets plus the mandatory payments
 * that no budget covers. The same money is counted once: a payment whose category or parent
 * has a budget is part of that budget. Yearly budgets and income plans are not in the limit.
 */
export function limitAllocation(settings: AppSettings, budgets: Budget[], date = new Date()): LimitAllocation {
  const monthly = activeBudgets(settings, budgets).filter(b => b.period !== 'yearly' && !isIncomeCategory(b.categoryId));
  const budgeted = new Set(monthly.map(b => b.categoryId));
  const budgetSum = monthly.reduce((s, b) => s + budgetLimit(b, date), 0);
  const mandatory = mandatoryCategories()
    .filter(c => !budgeted.has(c.id) && !(c.parentId && budgeted.has(c.parentId)))
    .reduce((s, c) => s + (c.mandatoryAmount ?? 0), 0);
  return { budgets: budgetSum, mandatory, total: budgetSum + mandatory };
}

/** The month's total limit: in the «budget» mode the budgets and mandatory payments added up, otherwise the one set by hand. */
export function monthlyLimit(settings: AppSettings, budgets: Budget[], date = new Date()): number {
  const mode = budgetMode(settings);
  if (mode === 'budget') return limitAllocation(settings, budgets, date).total;
  if (settings.monthlyLimit && settings.monthlyLimit > 0) return settings.monthlyLimit;
  return mode === 'combined' ? limitAllocation(settings, budgets, date).total : 0;
}

/** Categories of the mandatory payments (a parent's mark covers its subcategories). */
export function mandatoryCategoryIds(): Set<string> {
  return new Set(mandatoryCategories().map(c => c.id));
}

// The answer per category for one set of ids: looking a category up is slow for thousands of operations.
// A changed category makes a new set (mandatoryCategoryIds), so nothing stale is kept.
const mandatoryCache = new WeakMap<Set<string>, Map<string, boolean>>();

export function isMandatoryTx(t: Transaction, ids: Set<string>): boolean {
  if (ids.size === 0) return false;
  let known = mandatoryCache.get(ids);
  if (!known) { known = new Map(); mandatoryCache.set(ids, known); }
  let answer = known.get(t.categoryId);
  if (answer === undefined) {
    const parent = getCategoryById(t.categoryId)?.parentId;
    answer = ids.has(t.categoryId) || (!!parent && ids.has(parent));
    known.set(t.categoryId, answer);
  }
  return answer;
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
    /** Mandatory payments still due up to the balance forecast's day. */
    remainingMandatory: number;
    /** Mandatory payments still due this month (in `spend`). */
    monthMandatory: number;
    expectedIncome: number;
    /** Everyday (not mandatory) spending per day so far this month, and the days it is carried on for:
     *  to the month's end (`spend`) and to the forecast's day (`balance`). */
    pace: number;
    daysLeft: number;
    horizonDays: number;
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
  const upcoming = upcomingMandatory(transactions, today, until);
  const upcomingTotal = upcoming.reduce((s, p) => s + p.amount, 0);
  const liquid = liquidBalance(accounts);
  const freeUntilIncome = liquid - upcomingTotal;
  const daysUntil = Math.max(1, Math.ceil((until.getTime() - startOfDay(today).getTime()) / DAY));

  // The forecast takes the pace of everyday (not mandatory) spending so far and carries it
  // on to the month's end; mandatory payments are added as they are, not by pace.
  const ids = mandatoryCategoryIds();
  const variableSpent = monthTx.filter(t => !isMandatoryTx(t, ids)).reduce((s, t) => s + signedAmount(t), 0);
  const daysPassed = today.getDate();
  const daysLeft = dim - daysPassed;
  const pace = Math.max(0, variableSpent / daysPassed);
  const remainingMandatory = upcomingMandatory(transactions, today, nextMonth).reduce((s, p) => s + p.amount, 0);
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
    ? upcomingMandatory(transactions, today, horizon).reduce((s, p) => s + p.amount, 0)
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
      monthMandatory: remainingMandatory,
      expectedIncome,
      pace, daysLeft, horizonDays,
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
export function monthAnalytics(transactions: Transaction[], month: Date, today = new Date()): MonthAnalytics {
  const y = month.getFullYear();
  const m = month.getMonth();
  const isCurrent = y === today.getFullYear() && m === today.getMonth();
  const days = isCurrent ? today.getDate() : daysInMonth(y, m);
  // While the month is still going, it is compared with the same days of earlier months
  // (1st to today's date), not with whole months, so the comparison is fair mid-month.
  const monthExpense = (k: number) => {
    const s = new Date(y, m - k, 1);
    const lastDay = isCurrent ? Math.min(days, daysInMonth(s.getFullYear(), s.getMonth())) : daysInMonth(s.getFullYear(), s.getMonth());
    return monthTransactions(transactions, s)
      .filter(t => t.type === 'expense' && txDate(t).getDate() <= lastDay)
      .reduce((sum, t) => sum + signedAmount(t), 0);
  };
  const expense = monthExpense(0);
  const prevExpense = monthExpense(1);
  const prev6 = [1, 2, 3, 4, 5, 6].map(monthExpense).filter(v => v > 0);
  const avg6 = prev6.length ? prev6.reduce((a, b) => a + b, 0) / prev6.length : 0;
  const pct = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : null);

  const ids = mandatoryCategoryIds();
  let mandatory = 0;
  for (const t of monthTransactions(transactions, month)) {
    if (t.type === 'expense' && isMandatoryTx(t, ids)) mandatory += signedAmount(t);
  }
  return {
    expense, prevExpense, vsPrev: pct(expense, prevExpense), avg6, vsAvg6: pct(expense, avg6),
    avgDaily: expense / Math.max(1, days), mandatory, variable: expense - mandatory,
  };
}
