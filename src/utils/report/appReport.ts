// Connects the Excel report and the budget template to the app's data.
import { format } from 'date-fns';
import { localDayKey } from '../dateUtils';
import { Transaction, Budget, Category } from '../../types';
import { getCategoryById, getExpenseCategories, getIncomeCategories } from '../../data/categories';
import { useTransactionsStore } from '../../store/useTransactionsStore';
import { useCategoriesStore } from '../../store/useCategoriesStore';
import { buildBudgetPlan, fullName, ParsedPlan, ParsedLine, PlanSection, PlanLine } from './budgetPlan';
import { monthKey } from '../budgetPlan';
import { activeBudgets } from '../planning';
import { useAccountsStore } from '../../store/useAccountsStore';
import { useBudgetsStore } from '../../store/useBudgetsStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { buildReport, ReportBudget, ReportTransaction } from './buildReport';
import { BudgetRow } from './budgetTemplate';
import { saveBinary } from '../files';
import { tr, withLang, getLang } from '../../i18n';
import { WORLD_CURRENCIES } from '../../data/currencyList';
import { currencyName, rateToMain, userCurrencies } from '../currency';
import { signedAmount } from '../amounts';

const PERIOD_LABEL = { weekly: 'Неделя', monthly: 'Месяц', yearly: 'Год' } as const;

/** Top-level category and subcategory of a category id. */
export function splitCategory(categoryId: string): { parent?: Category; sub?: Category } {
  const cat = getCategoryById(categoryId);
  if (!cat) return {};
  if (cat.parentId) return { parent: getCategoryById(cat.parentId) ?? cat, sub: cat };
  return { parent: cat };
}

function toReportBudgets(budgets: Budget[]): ReportBudget[] {
  return budgets.flatMap(b => {
    const { parent, sub } = splitCategory(b.categoryId);
    if (!parent) return [];
    return [{ category: parent.name, subcategory: sub?.name ?? '', period: PERIOD_LABEL[b.period], limit: b.limit, rollover: b.rollover }];
  });
}

const currency = () => useSettingsStore.getState().settings.currencySymbol ?? '₸';
const stamp = () => format(new Date(), 'yyyy-MM-dd_HHmm');

/** Builds the Excel report for these operations and hands it to the user. */
export async function exportTransactionsReport(transactions: Transaction[], scope: string): Promise<void> {
  const accounts = useAccountsStore.getState().accounts;
  const accountName = (id?: string) => (id ? accounts.find(a => a.id === id)?.name : '') ?? tr('Удалённый счёт');
  const colors: Record<string, string> = {};
  const rows: ReportTransaction[] = transactions.map(t => {
    const { parent, sub } = splitCategory(t.categoryId);
    if (parent) colors[parent.name] = parent.color.replace('#', '').toUpperCase();
    return {
      date: localDayKey(t.date),
      type: t.type as ReportTransaction['type'],
      // Refunds go in as negative expenses, so every sum in the workbook nets them out.
      amount: signedAmount(t),
      category: t.type === 'transfer' ? (parent?.name ?? tr('Перевод')) : (parent?.name ?? tr('Без категории')),
      subcategory: sub?.name ?? '',
      account: accountName(t.accountId),
      toAccount: t.toAccountId ? accountName(t.toAccountId) : '',
      note: t.note ?? '',
      detail: t.detail ?? '',
    };
  });
  const bytes = buildReport({
    transactions: rows,
    budgets: toReportBudgets(activeBudgets(useSettingsStore.getState().settings, useBudgetsStore.getState().budgets)),
    categoryColors: colors,
    currency: currency(),
    scope,
    generatedAt: format(new Date(), 'dd.MM.yyyy HH:mm'),
  });
  await saveBinary(bytes, tr('Money_Control_отчёт_{v0}.xlsx', { v0: stamp() }));
}

// Currencies whose amounts run into thousands: plan sums are rounded to hundreds.
const BIG_UNIT = new Set(['KZT', 'RUB', 'UZS', 'KGS', 'TJS', 'AMD', 'JPY', 'KRW', 'IDR', 'VND', 'HUF', 'CLP', 'COP', 'IRR', 'PKR', 'NGN', 'MNT', 'BYR', 'LKR', 'ISK']);

/** Today's rates for every currency (per US dollar), or null when offline. */
async function worldRates(): Promise<Record<string, number> | null> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: ctl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.rates ?? null;
  } catch { return null; }
}

/** The Excel budget builder: categories, current budgets and 24 months of history, ready to fill in.
 *  The file is made in `lang` (the app's language by default). */
export async function downloadBudgetPlan(lang: string = getLang()): Promise<void> {
  const settings = useSettingsStore.getState().settings;
  // Currencies the plan can be made in, with their worth in the main currency: today's rates when
  // online, otherwise the rates the app knows. The main one first, then the user's, then the rest.
  const perUsd = await worldRates();
  const main = settings.currency;
  const factorOf = (code: string): number | null => {
    if (code === main) return 1;
    if (perUsd?.[code] && perUsd?.[main]) return perUsd[main] / perUsd[code];
    return rateToMain(code, settings);
  };
  const own = userCurrencies(settings);
  const codes = [main, ...own.filter(c => c !== main), ...WORLD_CURRENCIES.map(c => c.code).filter(c => c !== main && !own.includes(c)).sort()];
  // Everything up to the save runs synchronously, so all texts come out in `lang`.
  await withLang(lang, () => buildAndSave(settings, codes.flatMap(code => {
    const factor = factorOf(code);
    return factor && factor > 0 ? [{ code, label: `${code} — ${currencyName(code)}`, factor: Math.round(factor * 1e8) / 1e8 }] : [];
  })));
}

async function buildAndSave(settings: ReturnType<typeof useSettingsStore.getState>['settings'], currencies: { code: string; label: string; factor: number }[]): Promise<void> {
  const now = new Date();
  const factMonths = Array.from({ length: 24 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - 23 + i, 1)));
  const startDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const planMonths = Array.from({ length: 12 }, (_, i) => monthKey(new Date(startDate.getFullYear(), startDate.getMonth() + i, 1)));
  const index = new Map(factMonths.map((m, i) => [m, i]));

  // Amounts by category and month (in the main currency, refunds netted out).
  const own = new Map<string, number[]>();
  for (const t of useTransactionsStore.getState().transactions) {
    if (t.type !== 'expense' && t.type !== 'income') continue;
    const i = index.get(localDayKey(t.date).slice(0, 7));
    if (i === undefined) continue;
    if (!own.has(t.categoryId)) own.set(t.categoryId, new Array(24).fill(0));
    own.get(t.categoryId)![i] += signedAmount(t);
  }
  const budgets = useBudgetsStore.getState().budgets;
  const avg6 = (v: number[]) => v.slice(17, 23).reduce((s, x) => s + x, 0) / 6;

  const section = (all: Category[]): PlanSection => {
    const sec: PlanSection = { categories: [], ids: [], facts: [], lines: [] };
    for (const parent of all.filter(c => !c.parentId)) {
      const subs = all.filter(c => c.parentId === parent.id);
      const parentMonths = (own.get(parent.id) ?? new Array(24).fill(0)).slice();
      for (const s of subs) (own.get(s.id) ?? []).forEach((v, i) => { parentMonths[i] += v; });
      for (const cat of [parent, ...subs]) {
        const name = fullName(parent.name, cat === parent ? '' : cat.name);
        const b = budgets.find(x => x.categoryId === cat.id);
        const months = cat === parent ? parentMonths : own.get(cat.id) ?? new Array(24).fill(0);
        sec.categories.push({ parent: parent.name, sub: cat === parent ? '' : cat.name, mandatory: !!cat.mandatory, dueDay: cat.mandatory ? cat.mandatoryDay : undefined });
        sec.ids.push({ name, id: cat.id });
        sec.facts.push({ name, isSub: cat !== parent, months });
        // Lines: every top-level category, and subcategories that have a budget.
        if (cat !== parent && !b) continue;
        let line: PlanLine;
        if (b) {
          const planned = b.period === 'monthly' && planMonths.some(m => typeof b.months?.[m] === 'number');
          const base = b.period === 'yearly' ? Math.round(b.limit / 12) : b.limit;
          line = planned
            ? { name, method: 'manual', values: planMonths.map(m => typeof b.months?.[m] === 'number' ? b.months![m] : base) }
            : { name, method: 'fixed', amount: base };
        } else line = { name, method: avg6(months) > 0 ? 'avg6' : 'manual' };
        sec.lines.push(line);
      }
    }
    return sec;
  };

  const bytes = buildBudgetPlan({
    currency: settings.currency,
    start: planMonths[0],
    count: 12,
    rounding: BIG_UNIT.has(settings.currency) ? 100 : 10,
    factMonths,
    currencies,
    expense: section(getExpenseCategories()),
    income: section(getIncomeCategories()),
    generatedAt: format(now, 'dd.MM.yyyy HH:mm'),
  });
  await saveBinary(bytes, tr('Конструктор_бюджета_{v0}.xlsx', { v0: format(now, 'yyyy-MM-dd') }));
}

type Kind = 'income' | 'expense';
const lower = (s: string) => s.trim().toLowerCase();

/** The app category of a plan line: by its id from the file, otherwise by name. */
function resolveCategory(line: ParsedLine, kind: Kind): string | null {
  if (line.id) {
    const c = getCategoryById(line.id);
    if (c && !c.hidden && c.type === kind) return c.id;
  }
  const all = kind === 'income' ? getIncomeCategories() : getExpenseCategories();
  const parent = all.find(c => !c.parentId && lower(c.name) === lower(line.parent));
  if (!parent) return null;
  if (!line.sub) return parent.id;
  return all.find(c => c.parentId === parent.id && lower(c.name) === lower(line.sub))?.id ?? null;
}

export type PlanApplyMode = 'replace' | 'onlyNew';

export interface PlanPreview {
  months: string[];
  income: number[];          // planned income by month
  expense: number[];         // planned spending by month (subcategories inside a planned parent left out)
  mandatory: number;         // mandatory payments over the period
  lines: number;             // categories with a plan
  updates: number;           // of them already budgeted in the app
  newCategories: string[];
  problems: string[];
}

export function previewBudgetPlan(plan: ParsedPlan): PlanPreview {
  const p: PlanPreview = {
    months: plan.months, income: plan.months.map(() => 0), expense: plan.months.map(() => 0),
    mandatory: 0, lines: 0, updates: 0, newCategories: [], problems: plan.problems,
  };
  const budgets = useBudgetsStore.getState().budgets;
  for (const kind of ['income', 'expense'] as Kind[]) {
    const lines = plan[kind];
    for (const l of lines) {
      if (!l.values.some(v => v > 0)) continue;
      p.lines++;
      const id = resolveCategory(l, kind);
      if (!id) p.newCategories.push(l.name);
      else if (budgets.some(b => b.categoryId === id)) p.updates++;
      // A subcategory inside a planned parent is part of the parent's amount.
      const inside = !!l.sub && lines.some(o => !o.sub && lower(o.parent) === lower(l.parent) && o.values.some(v => v > 0));
      if (inside) continue;
      l.values.forEach((v, i) => { (kind === 'income' ? p.income : p.expense)[i] += v; });
      if (kind === 'expense' && l.mandatory) p.mandatory += l.values.reduce((s, v) => s + v, 0);
    }
  }
  return p;
}

export interface PlanApplyResult { added: number; updated: number; created: number; skipped: number }

/** Writes the plan into the app: monthly amounts on budgets, new categories, mandatory payments. */
export function applyBudgetPlan(plan: ParsedPlan, mode: PlanApplyMode): PlanApplyResult {
  const res: PlanApplyResult = { added: 0, updated: 0, created: 0, skipped: 0 };
  const cats = useCategoriesStore.getState();
  const store = useBudgetsStore.getState();
  const PALETTE = ['#5C98C8', '#65B872', '#CB964C', '#9F53AC', '#D0785C', '#39B5C5', '#C15B7E', '#8980D3'];
  for (const kind of ['income', 'expense'] as Kind[]) {
    for (const line of plan[kind]) {
      const hasPlan = line.values.some(v => v > 0);
      let id = resolveCategory(line, kind);
      if (!id) {
        if (!hasPlan) { res.skipped++; continue; }
        const all = kind === 'income' ? getIncomeCategories() : getExpenseCategories();
        let parent = all.find(c => !c.parentId && lower(c.name) === lower(line.parent));
        if (!parent) {
          const pid = cats.add({ name: line.parent.trim(), type: kind, icon: 'label', color: PALETTE[res.created % PALETTE.length], isCustom: true, sortOrder: 999 });
          res.created++;
          parent = getCategoryById(pid);
          id = pid;
        }
        if (line.sub && parent) {
          id = cats.add({ name: line.sub.trim(), type: kind, parentId: parent.id, icon: 'label', color: parent.color, isCustom: true, sortOrder: 999 });
          res.created++;
        }
        if (!id) { res.skipped++; continue; }
      }
      const existing = useBudgetsStore.getState().budgets.find(b => b.categoryId === id);
      if (existing && mode === 'onlyNew') { res.skipped++; continue; }
      if (!existing && !hasPlan) { res.skipped++; continue; }
      const months: Record<string, number> = { ...(existing?.months ?? {}) };
      plan.months.forEach((m, i) => { months[m] = Math.round(line.values[i] * 100) / 100; });
      // The «mandatory» column is a mark on the category: amount and day are required with it.
      if (kind === 'expense') {
        const cat = getCategoryById(id);
        if (line.mandatory) {
          const paid = line.values.filter(v => v > 0);
          const amount = paid.length ? Math.round(paid.reduce((s, v) => s + v, 0) / paid.length) : cat?.mandatoryAmount;
          if (amount && amount > 0) cats.update(id, { mandatory: true, mandatoryAmount: amount, mandatoryDay: line.dueDay ?? cat?.mandatoryDay ?? 31 });
        } else if (cat?.mandatory) {
          cats.update(id, { mandatory: undefined, mandatoryAmount: undefined, mandatoryDay: undefined });
        }
      }
      if (existing) {
        store.update(existing.id, {
          months,
          period: 'monthly',
          limit: existing.period === 'yearly' ? Math.round(existing.limit / 12) : existing.limit,
        });
        res.updated++;
      } else {
        store.add({ categoryId: id, limit: 0, period: 'monthly', rollover: false, months });
        res.added++;
      }
    }
  }
  return res;
}

export interface BudgetImportResult { added: number; updated: number; removed: number; skipped: number; problems: string[] }

/** Applies the rows of a filled-in template: adds new budgets, updates existing ones, removes those set to 0. */
export function applyBudgetRows(rows: BudgetRow[]): BudgetImportResult {
  const store = useBudgetsStore.getState();
  const cats = getExpenseCategories();
  const result: BudgetImportResult = { added: 0, updated: 0, removed: 0, skipped: 0, problems: [] };
  const lower = (s: string) => s.trim().toLowerCase();
  for (const row of rows) {
    if (row.limit === null) { result.skipped++; continue; }
    const parent = cats.find(c => !c.parentId && lower(c.name) === lower(row.category));
    if (!parent) { result.problems.push(tr('Строка {line}: нет категории «{category}»', { line: row.line, category: row.category })); continue; }
    let target = parent;
    if (row.subcategory) {
      const sub = cats.find(c => c.parentId === parent.id && lower(c.name) === lower(row.subcategory));
      if (!sub) { result.problems.push(tr('Строка {line}: у «{name}» нет подкатегории «{subcategory}»', { line: row.line, name: parent.name, subcategory: row.subcategory })); continue; }
      target = sub;
    }
    if (row.limit < 0) { result.problems.push(tr('Строка {line}: отрицательный лимит', { line: row.line })); continue; }
    const existing = useBudgetsStore.getState().budgets.find(b => b.categoryId === target.id);
    if (row.limit === 0) {
      if (existing) { store.remove(existing.id); result.removed++; } else result.skipped++;
      continue;
    }
    // Weekly budgets are gone: an old template's weekly limit becomes a monthly one.
    if (row.period === 'weekly') { row.limit = Math.round((row.limit * 52) / 12); row.period = 'monthly'; }
    if (existing) {
      if (existing.limit !== row.limit || existing.period !== row.period || existing.rollover !== row.rollover) {
        store.update(existing.id, { limit: row.limit, period: row.period, rollover: row.rollover });
        result.updated++;
      } else result.skipped++;
    } else {
      store.add({ categoryId: target.id, limit: row.limit, period: row.period, rollover: row.rollover });
      result.added++;
    }
  }
  return result;
}
