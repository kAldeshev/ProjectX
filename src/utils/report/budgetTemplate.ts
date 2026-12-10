// Reading the older simple budget template (one limit per category). New files come from the
// budget builder (budgetPlan.ts); this keeps files made by earlier versions loadable.
import { Row } from '../xlsx/reader';

export interface BudgetRow {
  line: number;          // Excel row number, for messages
  category: string;
  subcategory: string;
  period: 'weekly' | 'monthly' | 'yearly';
  limit: number | null;  // null: no limit entered (row skipped)
  rollover: boolean;
}

const norm = (v: unknown) => String(v ?? '').trim();

/** Reads the rows of a filled-in budget template. Columns are found by their headers. */
export function parseBudgetRows(rows: Row[]): BudgetRow[] {
  const headerIdx = rows.findIndex(r => r.some(v => /^категория$/i.test(norm(v))));
  if (headerIdx < 0) throw new Error('В файле нет колонки «Категория». Используйте шаблон бюджета.');
  const header = rows[headerIdx].map(v => norm(v).toLowerCase());
  const find = (test: (h: string) => boolean) => header.findIndex(test);
  const cCat = find(h => h === 'категория');
  const cSub = find(h => h.startsWith('подкатег'));
  const cPeriod = find(h => h.startsWith('период'));
  const cLimit = find(h => h.startsWith('лимит') && !h.includes('месяц'));
  const cRoll = find(h => h.startsWith('перенос'));
  if (cLimit < 0) throw new Error('В файле нет колонки «Лимит».');

  const out: BudgetRow[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const category = norm(r[cCat]);
    if (!category) continue;
    const rawLimit = r[cLimit];
    let limit: number | null = null;
    if (typeof rawLimit === 'number') limit = rawLimit;
    else if (norm(rawLimit)) {
      const n = Number(norm(rawLimit).replace(/\s/g, '').replace(',', '.').replace(/[^\d.-]/g, ''));
      limit = Number.isFinite(n) ? n : null;
    }
    const p = norm(cPeriod >= 0 ? r[cPeriod] : '').toLowerCase();
    out.push({
      line: i + 1,
      category,
      subcategory: cSub >= 0 ? norm(r[cSub]) : '',
      period: p.startsWith('нед') ? 'weekly' : p.startsWith('год') ? 'yearly' : 'monthly',
      limit,
      rollover: cRoll >= 0 && /^(да|yes|1|true)$/i.test(norm(r[cRoll])),
    });
  }
  return out;
}
