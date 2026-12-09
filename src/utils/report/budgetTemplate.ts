// The Excel template for importing budgets, and reading a filled-in template back.
import { Workbook, range, sheetRef } from '../xlsx/writer';
import { Row } from '../xlsx/reader';
import { ReportBudget, writeBudgetSheet, BUDGET } from './buildReport';

export interface TemplateInput {
  /** Budgets the user already has (they come pre-filled, so the file can also be used to edit them). */
  budgets: ReportBudget[];
  /** Expense categories: top-level names with their subcategories. */
  categories: { name: string; subcategories: string[] }[];
  currency: string;
}

export const PERIODS = ['Месяц', 'Неделя', 'Год'] as const;

export function buildBudgetTemplate(input: TemplateInput): Uint8Array {
  const wb = new Workbook();
  const st = wb.styles;
  const cur = input.currency.trim();
  const money = st.add({ border: 'all', borderColor: 'E5E7EB', numFmt: cur ? `#,##0 "${cur.replace(/"/g, '')}"` : '#,##0', fill: 'FEF3C7' });
  const sheet = wb.addSheet(BUDGET);
  const help = wb.addSheet('Инструкция');
  const lists = wb.addSheet('Списки');
  lists.hidden = true;
  sheet.tabColor = '10B981';

  // Existing budgets first, then a row for every category that has none yet.
  const have = new Set(input.budgets.map(b => `${b.category}\u0000${b.subcategory}`));
  const rows: ReportBudget[] = [
    ...input.budgets,
    ...input.categories
      .filter(c => !have.has(`${c.name}\u0000`))
      .map(c => ({ category: c.name, subcategory: '', period: 'Месяц' as const, limit: NaN, rollover: false })),
  ];
  const EXTRA = 40;   // empty rows for subcategory budgets and new lines
  // Categories without a budget get an empty limit for the user to fill in.
  const last = writeBudgetSheet(wb, sheet, rows.map(r => ({ ...r, limit: Number.isNaN(r.limit) ? ('' as any) : r.limit })), money, EXTRA);
  for (let r = rows.length + 1; r <= last; r++) sheet.set(3, r, '', money);

  // Drop-down lists.
  const catNames = input.categories.map(c => c.name);
  const subNames = [...new Set(input.categories.flatMap(c => c.subcategories))];
  const put = (c: number, title: string, items: string[]) => {
    lists.set(c, 0, title);
    items.forEach((v, i) => lists.set(c, i + 1, v));
    return sheetRef('Списки', range(c, 1, c, Math.max(items.length, 1)));
  };
  sheet.validations.push(
    { sqref: range(0, 1, 0, last, false), list: put(0, 'Категория', catNames), prompt: 'Категория расходов из приложения' },
    { sqref: range(1, 1, 1, last, false), list: put(1, 'Подкатегория', subNames), prompt: 'Необязательно: бюджет на подкатегорию' },
    { sqref: range(2, 1, 2, last, false), list: put(2, 'Период', [...PERIODS]) },
    { sqref: range(5, 1, 5, last, false), list: put(3, 'Перенос', ['Да', 'Нет']) },
  );

  // Category → subcategory reference, so it is clear which subcategory belongs where.
  const th = st.add({ bold: true, color: 'FFFFFF', fill: '374151', border: 'all' });
  const title = st.add({ bold: true, size: 14 });
  const text = st.add({ wrap: true, v: 'top' });
  help.set(0, 0, 'Как заполнить шаблон бюджета', title);
  [
    '1. На листе «Бюджет» в колонке «Лимит» укажите сумму для нужных категорий. Строки без лимита не загружаются.',
    '2. «Период»: Месяц, Неделя или Год — за какой срок действует лимит.',
    '3. «Подкатегория» необязательна: заполните её, чтобы задать отдельный бюджет на подкатегорию (категория — родительская).',
    '4. «Перенос остатка»: Да — неизрасходованный остаток переходит на следующий период.',
    '5. Лимит 0 удаляет существующий бюджет этой категории.',
    '6. Названия категорий должны совпадать с приложением — выбирайте их из выпадающего списка.',
    '7. Сохраните файл и в приложении откройте Настройки → Импорт данных → «Загрузить бюджет из Excel».',
    '   Бюджеты, которые уже есть в приложении, обновятся; новые — добавятся.',
  ].forEach((line, i) => help.set(0, i + 2, line, text));
  const ref0 = 12;
  help.set(0, ref0, 'Категории и подкатегории в приложении', title);
  help.set(0, ref0 + 1, 'Категория', th);
  help.set(1, ref0 + 1, 'Подкатегории', th);
  input.categories.forEach((c, i) => {
    help.set(0, ref0 + 2 + i, c.name);
    help.set(1, ref0 + 2 + i, c.subcategories.join(', '));
  });
  // The instructions are long lines: merge them across both columns.
  for (let i = 0; i < 8; i++) help.merge(0, i + 2, 1, i + 2);
  help.colWidths = { 0: 30, 1: 90 };
  return wb.toBytes();
}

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
