// Connects the Excel report and the budget template to the app's data.
import { format } from 'date-fns';
import { localDayKey } from '../dateUtils';
import { Transaction, Budget, Category } from '../../types';
import { getCategoryById, getExpenseCategories } from '../../data/categories';
import { useAccountsStore } from '../../store/useAccountsStore';
import { useBudgetsStore } from '../../store/useBudgetsStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { buildReport, ReportBudget, ReportTransaction } from './buildReport';
import { buildBudgetTemplate, BudgetRow } from './budgetTemplate';
import { saveBinary } from '../files';
import { tr } from '../../i18n';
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
    budgets: toReportBudgets(useBudgetsStore.getState().budgets),
    categoryColors: colors,
    currency: currency(),
    scope,
    generatedAt: format(new Date(), 'dd.MM.yyyy HH:mm'),
  });
  await saveBinary(bytes, tr('Money_Control_отчёт_{v0}.xlsx', { v0: stamp() }));
}

/** The budget template, pre-filled with the current budgets and every expense category. */
export async function downloadBudgetTemplate(): Promise<void> {
  const all = getExpenseCategories();
  const categories = all.filter(c => !c.parentId).map(c => ({
    name: c.name,
    subcategories: all.filter(s => s.parentId === c.id).map(s => s.name),
  }));
  const bytes = buildBudgetTemplate({
    budgets: toReportBudgets(useBudgetsStore.getState().budgets),
    categories,
    currency: currency(),
  });
  await saveBinary(bytes, tr('Money_Control_шаблон_бюджета.xlsx'));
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
