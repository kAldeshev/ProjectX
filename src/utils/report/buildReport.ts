// Builds the Excel report: a dashboard driven by filter cells, the exported operations and the budget.
// Every number on the dashboard is an Excel formula over the «Операции» sheet, so changing a filter
// (period, type, account, category, subcategory, note text) recalculates all tables and charts.
import { Workbook, Sheet, range, ref, sheetRef } from '../xlsx/writer';

export interface ReportTransaction {
  date: string;              // yyyy-MM-dd
  type: 'expense' | 'income' | 'transfer';
  amount: number;
  category: string;          // top-level category name
  subcategory: string;       // '' when the operation has none
  account: string;
  toAccount: string;         // transfers only
  note: string;
  detail: string;
}

export interface ReportBudget {
  category: string;
  subcategory: string;
  period: 'Месяц' | 'Неделя' | 'Год';
  limit: number;
  rollover: boolean;
}

export interface ReportInput {
  transactions: ReportTransaction[];
  budgets: ReportBudget[];
  /** Colours of categories by name, 'RRGGBB', for the structure chart. */
  categoryColors: Record<string, string>;
  currency: string;
  /** A line describing what was exported (period and filters chosen in the app). */
  scope: string;
  generatedAt: string;       // dd.MM.yyyy HH:mm
}

export const OPS = 'Операции';
export const BUDGET = 'Бюджет';
const DASH = 'Дашборд';
const LISTS = 'Списки';

const TYPE_LABEL = { expense: 'Расход', income: 'Доход', transfer: 'Перевод' } as const;
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const PALETTE = ['E8534A', '3B82F6', 'F59E0B', '10B981', '8B5CF6', 'EC4899', '14B8A6', 'F97316', '6366F1', '84CC16', '06B6D4', 'A855F7'];

const C = {
  text: '1F2937', muted: '6B7280', primary: 'E8534A', income: '16A34A', expense: 'DC2626',
  budget: '94A3B8', header: '374151', panel: 'F9FAFB', line: 'E5E7EB', filter: 'FEF3C7', filterLine: 'F59E0B',
};

function weekday(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return WEEKDAYS[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7];
}
const monthLabel = (key: string) => `${MONTHS_SHORT[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

function monthsBetween(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** Monthly equivalent of a budget limit, as the «Бюджет» sheet computes it. */
export const MONTHLY_FORMULA = (periodCell: string, limitCell: string) =>
  `IF(${limitCell}="","",${limitCell}*IF(${periodCell}="Неделя",52/12,IF(${periodCell}="Год",1/12,1)))`;

/** Writes the «Бюджет» sheet (also the import template); `money` is the style for limits. Returns the last data row index. */
export function writeBudgetSheet(wb: Workbook, sheet: Sheet, budgets: ReportBudget[], money: number, extraRows = 0): number {
  const st = wb.styles;
  const th = st.add({ bold: true, color: 'FFFFFF', fill: C.header, h: 'center', v: 'center', wrap: true, border: 'all', borderColor: '4B5563' });
  const td = st.add({ border: 'all', borderColor: C.line });
  const tdCalc = st.add({ border: 'all', borderColor: C.line, numFmt: '#,##0', color: C.muted, italic: true });
  ['Категория', 'Подкатегория', 'Период', 'Лимит', 'Лимит в месяц', 'Перенос остатка'].forEach((h, c) => sheet.set(c, 0, h, th));
  sheet.rowHeights[0] = 28;
  const rows = budgets.length + extraRows;
  for (let i = 0; i < rows; i++) {
    const r = i + 1;
    const b = budgets[i];
    sheet.set(0, r, b?.category ?? '', td);
    sheet.set(1, r, b?.subcategory ?? '', td);
    sheet.set(2, r, b?.period ?? '', td);
    sheet.set(3, r, b ? b.limit : '', money);
    sheet.formula(4, r, MONTHLY_FORMULA(ref(2, r), ref(3, r)), tdCalc);
    sheet.set(5, r, b ? (b.rollover ? 'Да' : 'Нет') : '', td);
  }
  Object.assign(sheet.colWidths, { 0: 24, 1: 22, 2: 13, 3: 15, 4: 18, 5: 19 });
  sheet.freeze = { col: 0, row: 1 };
  sheet.autoFilter = range(0, 0, 5, Math.max(rows, 1), false);
  return Math.max(rows, 1);
}

export function buildReport(input: ReportInput): Uint8Array {
  const wb = new Workbook();
  const st = wb.styles;
  const cur = input.currency.trim();
  const moneyFmt = cur ? `#,##0 "${cur.replace(/"/g, '')}"` : '#,##0';

  // ---------- styles ----------
  const S = {
    title: st.add({ bold: true, size: 18, color: C.text }),
    subtitle: st.add({ size: 9, color: C.muted, italic: true }),
    section: st.add({ bold: true, size: 12, color: C.primary, border: 'bottom', borderColor: C.primary }),
    th: st.add({ bold: true, color: 'FFFFFF', fill: C.header, h: 'center', v: 'center', wrap: true, border: 'all', borderColor: '4B5563' }),
    td: st.add({ border: 'all', borderColor: C.line }),
    tdBold: st.add({ border: 'all', borderColor: C.line, bold: true }),
    tdMoney: st.add({ border: 'all', borderColor: C.line, numFmt: moneyFmt }),
    tdPct: st.add({ border: 'all', borderColor: C.line, numFmt: '0%', h: 'right' }),
    tdNum: st.add({ border: 'all', borderColor: C.line, numFmt: '#,##0' }),
    tdDate: st.add({ border: 'all', borderColor: C.line, numFmt: 'dd.mm.yyyy', h: 'center' }),
    tdCenter: st.add({ border: 'all', borderColor: C.line, h: 'center' }),
    totText: st.add({ border: 'all', borderColor: C.line, bold: true, fill: 'F3F4F6' }),
    totMoney: st.add({ border: 'all', borderColor: C.line, bold: true, fill: 'F3F4F6', numFmt: moneyFmt }),
    totPct: st.add({ border: 'all', borderColor: C.line, bold: true, fill: 'F3F4F6', numFmt: '0%', h: 'right' }),
    filterLabel: st.add({ bold: true, color: C.text, fill: 'F3F4F6', border: 'all', borderColor: C.line, h: 'right' }),
    filterInput: st.add({ bold: true, color: '92400E', fill: C.filter, border: 'all', borderColor: C.filterLine }),
    filterDate: st.add({ bold: true, color: '92400E', fill: C.filter, border: 'all', borderColor: C.filterLine, numFmt: 'dd.mm.yyyy', h: 'left' }),
    filterCalc: st.add({ bold: true, color: C.muted, fill: 'F3F4F6', border: 'all', borderColor: C.line, numFmt: '0', h: 'left' }),
    hint: st.add({ size: 9, color: C.muted, italic: true, wrap: true, v: 'top' }),
    kpiLabel: st.add({ size: 9, color: C.muted, fill: C.panel, border: 'top', borderColor: C.line }),
    kpiMoney: st.add({ bold: true, size: 15, color: C.text, fill: C.panel, numFmt: moneyFmt, h: 'left' }),
    kpiIncome: st.add({ bold: true, size: 15, color: C.income, fill: C.panel, numFmt: moneyFmt, h: 'left' }),
    kpiExpense: st.add({ bold: true, size: 15, color: C.expense, fill: C.panel, numFmt: moneyFmt, h: 'left' }),
    kpiPct: st.add({ bold: true, size: 15, color: C.text, fill: C.panel, numFmt: '0%', h: 'left' }),
    kpiNum: st.add({ bold: true, size: 15, color: C.text, fill: C.panel, numFmt: '#,##0', h: 'left' }),
    kpiText: st.add({ bold: true, size: 13, color: C.text, fill: C.panel, h: 'left' }),
    empty: st.add({ italic: true, color: C.muted }),
  };
  const red = st.dxf({ color: 'B91C1C', fill: 'FEE2E2', bold: true });
  const amber = st.dxf({ color: '92400E', fill: 'FEF3C7', bold: true });
  const green = st.dxf({ color: '166534', fill: 'DCFCE7', bold: true });
  const redText = st.dxf({ color: 'DC2626' });

  const tx = [...input.transactions].sort((a, b) => a.date.localeCompare(b.date));
  const n = tx.length;
  const last = Math.max(n, 1);           // last data row index on «Операции»
  const col = (c: number) => sheetRef(OPS, range(c, 1, c, last));
  const OP = {
    date: col(0), month: col(2), weekday: col(3), type: col(4), cat: col(5), sub: col(6),
    acc: col(7), toAcc: col(8), amount: col(9), flag: col(13), expense: col(14), key: col(15),
  };
  const sumIfs = (...criteria: string[]) => `SUMIFS(${OP.amount},${OP.flag},1${criteria.map(c => `,${c}`).join('')})`;

  const dash = wb.addSheet(DASH);
  const ops = wb.addSheet(OPS);
  const bud = wb.addSheet(BUDGET);
  const lists = wb.addSheet(LISTS);
  lists.hidden = true;
  dash.tabColor = C.primary;
  ops.tabColor = '3B82F6';
  bud.tabColor = '10B981';
  dash.gridLines = false;

  // Filter cells on the dashboard (zero-based col, row).
  const F = {
    from: ref(2, 3, true), to: ref(4, 3, true), type: ref(6, 3, true), acc: ref(8, 3, true),
    cat: ref(2, 4, true), sub: ref(4, 4, true), note: ref(6, 4, true), days: ref(8, 4, true),
  };
  const D = (cell: string) => sheetRef(DASH, cell);

  // ---------- «Операции» ----------
  const opHeaders = ['Дата', 'Год', 'Месяц', 'День недели', 'Тип', 'Категория', 'Подкатегория', 'Счёт', 'Счёт зачисления',
    'Сумма', 'Сумма со знаком', 'Заметка', 'Детали', 'В фильтре дашборда', 'Расход в фильтре', 'Ключ'];
  opHeaders.forEach((h, c) => ops.set(c, 0, h, S.th));
  ops.rowHeights[0] = 30;
  tx.forEach((t, i) => {
    const r = i + 1;
    const k = r + 1;   // Excel row number
    ops.set(0, r, { date: t.date }, S.tdDate);
    ops.set(1, r, Number(t.date.slice(0, 4)), S.tdCenter);
    ops.set(2, r, t.date.slice(0, 7), S.tdCenter);
    ops.set(3, r, weekday(t.date), S.tdCenter);
    ops.set(4, r, TYPE_LABEL[t.type], S.td);
    ops.set(5, r, t.category, S.td);
    ops.set(6, r, t.subcategory, S.td);
    ops.set(7, r, t.account, S.td);
    ops.set(8, r, t.toAccount, S.td);
    ops.set(9, r, t.amount, S.tdMoney);
    ops.set(10, r, t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0, S.tdMoney);
    ops.set(11, r, t.note, S.td);
    ops.set(12, r, t.detail, S.td);
    ops.formula(13, r,
      `IF(AND(OR(${D(F.from)}="",A${k}>=${D(F.from)}),OR(${D(F.to)}="",A${k}<=${D(F.to)}),` +
      `OR(${D(F.type)}="Все",E${k}=${D(F.type)}),OR(${D(F.acc)}="Все",H${k}=${D(F.acc)},I${k}=${D(F.acc)}),` +
      `OR(${D(F.cat)}="Все",F${k}=${D(F.cat)}),OR(${D(F.sub)}="Все",G${k}=${D(F.sub)}),` +
      `OR(${D(F.note)}="",ISNUMBER(SEARCH(${D(F.note)},L${k}&" "&M${k})))),1,0)`, S.tdCenter);
    ops.formula(14, r, `IF(AND(N${k}=1,E${k}="Расход"),J${k},0)`, S.tdMoney);
    // Unique key so the top-10 table can find each row even when amounts repeat.
    ops.formula(15, r, `IF(O${k}>0,O${k}+ROW()/10000000,0)`, S.td);
  });
  Object.assign(ops.colWidths, { 0: 11, 1: 6, 2: 9, 3: 7, 4: 9, 5: 20, 6: 18, 7: 16, 8: 16, 9: 13, 10: 14, 11: 32, 12: 22, 13: 10, 14: 12, 15: 8 });
  ops.hiddenCols.add(14);
  ops.hiddenCols.add(15);
  ops.freeze = { col: 1, row: 1 };
  ops.autoFilter = range(0, 0, 13, last, false);
  ops.colorScale(range(13, 1, 13, last, false), 'F3F4F6', 'BBF7D0');

  // ---------- «Бюджет» ----------
  const budLast = writeBudgetSheet(wb, bud, input.budgets, S.tdMoney);
  const BUD = {
    cat: sheetRef(BUDGET, range(0, 1, 0, budLast)), sub: sheetRef(BUDGET, range(1, 1, 1, budLast)),
    monthly: sheetRef(BUDGET, range(4, 1, 4, budLast)),
  };

  // ---------- lists for the filter drop-downs ----------
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
  const accountsList = uniq(tx.flatMap(t => [t.account, t.toAccount]));
  const categoriesList = uniq(tx.map(t => t.category));
  const subsList = uniq(tx.map(t => t.subcategory));
  const writeList = (c: number, title: string, items: string[]) => {
    lists.set(c, 0, title, S.tdBold);
    ['Все', ...items].forEach((v, i) => lists.set(c, i + 1, v));
    return sheetRef(LISTS, range(c, 1, c, items.length + 1));
  };
  const typeList = writeList(0, 'Тип', ['Расход', 'Доход', 'Перевод']);
  const accList = writeList(1, 'Счёт', accountsList);
  const catList = writeList(2, 'Категория', categoriesList);
  const subList = writeList(3, 'Подкатегория', subsList);

  // ---------- «Дашборд» ----------
  Object.assign(dash.colWidths, { 0: 3, 1: 24, 2: 15, 3: 15, 4: 15, 5: 15, 6: 15, 7: 15, 8: 15, 9: 3 });
  for (let c = 10; c <= 22; c++) dash.colWidths[c] = 9.5;
  dash.hiddenCols.add(0);   // column A keeps helper keys
  dash.set(1, 0, 'Money Control — анализ финансов', S.title);
  dash.rowHeights[0] = 30;
  dash.set(1, 1, `Выгружено ${input.generatedAt} · ${input.scope} · операций: ${n}`, S.subtitle);

  const firstDate = tx[0]?.date ?? '';
  const lastDate = tx[n - 1]?.date ?? '';
  const filterRow = (r: number, items: [string, number, (string | number | { date: string }), number, string?][]) => {
    for (const [label, c, value, style, list] of items) {
      dash.set(c - 1, r, label, S.filterLabel);
      if (typeof value === 'string' && value.startsWith('=')) dash.formula(c, r, value, style);
      else dash.set(c, r, value, style);
      if (list) dash.validations.push({ sqref: ref(c, r), list });
    }
  };
  filterRow(3, [
    ['Дата с', 2, firstDate ? { date: firstDate } : '', S.filterDate],
    ['Дата по', 4, lastDate ? { date: lastDate } : '', S.filterDate],
    ['Тип', 6, 'Все', S.filterInput, typeList],
    ['Счёт', 8, 'Все', S.filterInput, accList],
  ]);
  filterRow(4, [
    ['Категория', 2, 'Все', S.filterInput, catList],
    ['Подкатегория', 4, 'Все', S.filterInput, subList],
    ['Заметка', 6, '', S.filterInput],
    ['Дней в периоде', 8, `=IF(OR(${F.from}="",${F.to}=""),1,MAX(1,${F.to}-${F.from}+1))`, S.filterCalc],
  ]);
  dash.set(1, 5, 'Жёлтые ячейки — фильтры: даты вводятся вручную, «Заметка» — любое слово из заметки, остальное выбирается из списка («Все» — без фильтра). ' +
    'Все таблицы и графики ниже пересчитываются сразу. Бюджет на период = бюджет в месяц × дней в периоде / 30,4.', S.hint);
  dash.merge(1, 5, 8, 5);
  dash.rowHeights[5] = 26;
  dash.freeze = { col: 0, row: 6 };
  const MONTHS_IN_PERIOD = `(${F.days}/30.4375)`;

  let row = 7;
  const section = (title: string) => {
    dash.set(1, row, title, S.section);
    dash.style(2, row, 8, row, S.section);
    dash.rowHeights[row] = 20;
    row += 2;
  };
  const header = (cols: string[], startCol = 1) => {
    cols.forEach((h, i) => dash.set(startCol + i, row, h, S.th));
    dash.rowHeights[row] = 30;
    row++;
  };
  const charts: { from: number; to: number }[] = [];
  /** Places a chart to the right of the tables, below the previous one. */
  const chartSlot = (minRow: number, height = 18) => {
    const prev = charts[charts.length - 1];
    const from = Math.max(minRow, prev ? prev.to + 1 : 0);
    const slot = { from, to: from + height };
    charts.push(slot);
    return slot;
  };

  // Key figures
  section('Ключевые показатели');
  const kpi = (c: number, r: number, label: string, formula: string, style: number) => {
    dash.set(c, r, label, S.kpiLabel);
    dash.style(c + 1, r, c + 1, r, S.kpiLabel);
    dash.formula(c, r + 1, formula, style);
    dash.style(c + 1, r + 1, c + 1, r + 1, style);
    dash.merge(c, r + 1, c + 1, r + 1);
    dash.rowHeights[r + 1] = 24;
  };
  const kpiTop = row;
  const INC = `${sumIfs(`${OP.type},"Доход"`)}`;
  const EXP = `${sumIfs(`${OP.type},"Расход"`)}`;
  const incCell = ref(1, kpiTop + 1, true);
  const expCell = ref(3, kpiTop + 1, true);
  kpi(1, kpiTop, 'Доходы', INC, S.kpiIncome);
  kpi(3, kpiTop, 'Расходы', EXP, S.kpiExpense);
  kpi(5, kpiTop, 'Баланс (доходы − расходы)', `${incCell}-${expCell}`, S.kpiMoney);
  kpi(7, kpiTop, 'Норма сбережений', `IF(${incCell}>0,(${incCell}-${expCell})/${incCell},0)`, S.kpiPct);
  // Budget cells are filled in once the category table exists (forward references are fine in Excel).
  const kpi2 = kpiTop + 2;
  kpi(1, kpi2, 'Операций', `SUM(${OP.flag})`, S.kpiNum);
  kpi(3, kpi2, 'Средний расход в день', `${expCell}/${F.days}`, S.kpiMoney);
  const kpi3 = kpiTop + 4;
  kpi(3, kpi3, 'Крупнейший расход', `MAX(${OP.expense})`, S.kpiMoney);
  kpi(5, kpi3, 'Средний чек расхода', `IFERROR(${expCell}/COUNTIFS(${OP.flag},1,${OP.type},"Расход"),0)`, S.kpiMoney);
  kpi(7, kpi3, 'Переводы между счетами', sumIfs(`${OP.type},"Перевод"`), S.kpiMoney);
  row = kpiTop + 7;

  // Budget vs actual by expense category
  const expenseTotals = new Map<string, number>();
  for (const t of tx) if (t.type === 'expense') expenseTotals.set(t.category, (expenseTotals.get(t.category) ?? 0) + t.amount);
  const budgetCats = input.budgets.map(b => b.category);
  const cats = [...new Set([...expenseTotals.keys(), ...budgetCats])]
    .sort((a, b) => (expenseTotals.get(b) ?? 0) - (expenseTotals.get(a) ?? 0) || a.localeCompare(b, 'ru'));

  section('Бюджет и факт по категориям расходов');
  header(['Категория', 'Бюджет в месяц', 'Бюджет на период', 'Факт', 'Остаток бюджета', 'Исполнение', 'Доля в расходах', 'Статус']);
  const catTop = row;
  const catSlot = chartSlot(catTop - 2, Math.max(16, cats.length + 4));
  if (cats.length === 0) { dash.set(1, row, 'Нет расходов', S.empty); row++; }
  cats.forEach(cat => {
    const k = row + 1;
    dash.set(1, row, cat, S.tdBold);
    dash.formula(2, row, `SUMIFS(${BUD.monthly},${BUD.cat},B${k},${BUD.sub},"")`, S.tdMoney);
    dash.formula(3, row, `C${k}*${MONTHS_IN_PERIOD}`, S.tdMoney);
    dash.formula(4, row, sumIfs(`${OP.type},"Расход"`, `${OP.cat},B${k}`), S.tdMoney);
    dash.formula(5, row, `IF(D${k}=0,"",D${k}-E${k})`, S.tdMoney);
    dash.formula(6, row, `IF(D${k}=0,"",E${k}/D${k})`, S.tdPct);
    dash.formula(7, row, `IF(${expCell}=0,0,E${k}/${expCell})`, S.tdPct);
    dash.formula(8, row, `IF(D${k}=0,IF(E${k}>0,"Без бюджета","—"),IF(E${k}>D${k},"Превышен",IF(E${k}>=0.9*D${k},"На грани","В норме")))`, S.tdCenter);
    row++;
  });
  const catBottom = Math.max(row - 1, catTop);
  const catTotal = row;
  if (cats.length) {
    const t = catTotal + 1;
    dash.set(1, catTotal, 'Итого', S.totText);
    dash.formula(2, catTotal, `SUM(C${catTop + 1}:C${catBottom + 1})`, S.totMoney);
    dash.formula(3, catTotal, `SUM(D${catTop + 1}:D${catBottom + 1})`, S.totMoney);
    dash.formula(4, catTotal, `SUM(E${catTop + 1}:E${catBottom + 1})`, S.totMoney);
    // Totals compare the budget with spending in budgeted categories only.
    dash.formula(5, catTotal, `IF(D${t}=0,"",D${t}-SUMIFS(E${catTop + 1}:E${catBottom + 1},D${catTop + 1}:D${catBottom + 1},">0"))`, S.totMoney);
    dash.formula(6, catTotal, `IF(D${t}=0,"",SUMIFS(E${catTop + 1}:E${catBottom + 1},D${catTop + 1}:D${catBottom + 1},">0")/D${t})`, S.totPct);
    dash.formula(7, catTotal, `IF(${expCell}=0,0,E${t}/${expCell})`, S.totPct);
    dash.formula(8, catTotal, `IF(D${t}=0,"",IF(G${t}>1,"Превышен",IF(G${t}>=0.9,"На грани","В норме")))`, S.totText);
    const status = range(8, catTop, 8, catTotal, false);
    dash.whenFormula(status, `${ref(8, catTop)}="Превышен"`, red);
    dash.whenFormula(status, `${ref(8, catTop)}="На грани"`, amber);
    dash.whenFormula(status, `${ref(8, catTop)}="В норме"`, green);
    dash.whenFormula(range(5, catTop, 5, catTotal, false), `AND(ISNUMBER(${ref(5, catTop)}),${ref(5, catTop)}<0)`, redText);
    dash.dataBar(range(6, catTop, 6, catBottom, false), 'F87171', 0, 1);
    dash.dataBar(range(7, catTop, 7, catBottom, false), '60A5FA', 0, 1);
    row++;
    // Budget KPI now that the table exists.
    kpi(5, kpi2, 'Бюджет на период', `D${t}`, S.kpiMoney);
    kpi(7, kpi2, 'Исполнение бюджета', `IF(D${t}=0,0,G${t})`, S.kpiPct);
    kpi(1, kpi3, 'Главная статья расходов',
      `IF(${expCell}=0,"—",INDEX(B${catTop + 1}:B${catBottom + 1},MATCH(MAX(E${catTop + 1}:E${catBottom + 1}),E${catTop + 1}:E${catBottom + 1},0)))`, S.kpiText);
    const cats1 = sheetRef(DASH, range(1, catTop, 1, catBottom));
    dash.charts.push({
      type: 'col', title: 'Бюджет и факт по категориям', from: [10, catSlot.from], to: [21, catSlot.to],
      categories: cats1,
      series: [
        { name: 'Бюджет на период', ref: sheetRef(DASH, range(3, catTop, 3, catBottom)), color: C.budget },
        { name: 'Факт', ref: sheetRef(DASH, range(4, catTop, 4, catBottom)), color: C.primary },
      ],
    });
    const pieSlot = chartSlot(catSlot.to + 1, 18);
    dash.charts.push({
      type: 'doughnut', title: 'Структура расходов', from: [10, pieSlot.from], to: [21, pieSlot.to],
      categories: cats1, series: [{ name: 'Факт', ref: sheetRef(DASH, range(4, catTop, 4, catBottom)) }],
      pointColors: cats.map((c, i) => input.categoryColors[c] ?? PALETTE[i % PALETTE.length]),
    });
  } else {
    kpi(5, kpi2, 'Бюджет на период', '0', S.kpiMoney);
    kpi(7, kpi2, 'Исполнение бюджета', '0', S.kpiPct);
    kpi(1, kpi3, 'Главная статья расходов', '"—"', S.kpiText);
  }
  row++;

  // Subcategories
  const subPairs = new Map<string, { cat: string; sub: string; total: number }>();
  for (const t of tx) if (t.type === 'expense' && t.subcategory) {
    const key = `${t.category}\u0000${t.subcategory}`;
    const p = subPairs.get(key) ?? { cat: t.category, sub: t.subcategory, total: 0 };
    p.total += t.amount;
    subPairs.set(key, p);
  }
  for (const b of input.budgets) if (b.subcategory) {
    const key = `${b.category}\u0000${b.subcategory}`;
    if (!subPairs.has(key)) subPairs.set(key, { cat: b.category, sub: b.subcategory, total: 0 });
  }
  if (subPairs.size) {
    section('Подкатегории расходов');
    header(['Категория', 'Подкатегория', 'Бюджет на период', 'Факт', 'Остаток бюджета', 'Исполнение', 'Доля в категории']);
    const top = row;
    [...subPairs.values()]
      .sort((a, b) => a.cat.localeCompare(b.cat, 'ru') || b.total - a.total)
      .forEach(p => {
        const k = row + 1;
        dash.set(1, row, p.cat, S.td);
        dash.set(2, row, p.sub, S.tdBold);
        dash.formula(3, row, `SUMIFS(${BUD.monthly},${BUD.cat},B${k},${BUD.sub},C${k})*${MONTHS_IN_PERIOD}`, S.tdMoney);
        dash.formula(4, row, sumIfs(`${OP.type},"Расход"`, `${OP.cat},B${k}`, `${OP.sub},C${k}`), S.tdMoney);
        dash.formula(5, row, `IF(D${k}=0,"",D${k}-E${k})`, S.tdMoney);
        dash.formula(6, row, `IF(D${k}=0,"",E${k}/D${k})`, S.tdPct);
        dash.formula(7, row, `IFERROR(E${k}/${sumIfs(`${OP.type},"Расход"`, `${OP.cat},B${k}`)},0)`, S.tdPct);
        row++;
      });
    dash.dataBar(range(6, top, 6, row - 1, false), 'F87171', 0, 1);
    dash.dataBar(range(7, top, 7, row - 1, false), '60A5FA', 0, 1);
    dash.whenFormula(range(5, top, 5, row - 1, false), `AND(ISNUMBER(${ref(5, top)}),${ref(5, top)}<0)`, redText);
    row++;
  }

  // Monthly dynamics
  const months = firstDate ? monthsBetween(firstDate, lastDate) : [];
  if (months.length) {
    section('Динамика по месяцам');
    header(['Месяц', 'Доходы', 'Расходы', 'Баланс', 'Накопленный баланс', 'Бюджет', 'Расходы к бюджету', 'Расходы к пред. месяцу']);
    const top = row;
    const slot = chartSlot(top - 2, 17);
    months.forEach((m, i) => {
      const k = row + 1;
      dash.set(0, row, m);
      dash.set(1, row, monthLabel(m), S.tdBold);
      dash.formula(2, row, sumIfs(`${OP.type},"Доход"`, `${OP.month},$A${k}`), S.tdMoney);
      dash.formula(3, row, sumIfs(`${OP.type},"Расход"`, `${OP.month},$A${k}`), S.tdMoney);
      dash.formula(4, row, `C${k}-D${k}`, S.tdMoney);
      dash.formula(5, row, i === 0 ? `E${k}` : `F${k - 1}+E${k}`, S.tdMoney);
      // Budget for the month follows the category filter.
      dash.formula(6, row, `IF(${F.cat}="Все",SUMIFS(${BUD.monthly},${BUD.sub},""),SUMIFS(${BUD.monthly},${BUD.cat},${F.cat},${BUD.sub},""))`, S.tdMoney);
      dash.formula(7, row, `IF(G${k}=0,"",D${k}/G${k})`, S.tdPct);
      dash.formula(8, row, i === 0 ? '""' : `IF(D${k - 1}=0,"",D${k}/D${k - 1}-1)`, S.tdPct);
      row++;
    });
    const bottom = row - 1;
    dash.whenFormula(range(4, top, 5, bottom, false), `${ref(4, top)}<0`, redText);
    dash.whenFormula(range(7, top, 7, bottom, false), `AND(ISNUMBER(${ref(7, top)}),${ref(7, top)}>1)`, red);
    dash.whenFormula(range(8, top, 8, bottom, false), `AND(ISNUMBER(${ref(8, top)}),${ref(8, top)}>0)`, redText);
    const labels = sheetRef(DASH, range(1, top, 1, bottom));
    dash.charts.push({
      type: 'col', title: 'Доходы и расходы по месяцам', from: [10, slot.from], to: [21, slot.to], categories: labels,
      series: [
        { name: 'Доходы', ref: sheetRef(DASH, range(2, top, 2, bottom)), color: C.income },
        { name: 'Расходы', ref: sheetRef(DASH, range(3, top, 3, bottom)), color: C.primary },
      ],
    });
    const slot2 = chartSlot(slot.to + 1, 17);
    dash.charts.push({
      type: 'line', title: 'Расходы, бюджет и накопленный баланс', from: [10, slot2.from], to: [21, slot2.to], categories: labels,
      series: [
        { name: 'Расходы', ref: sheetRef(DASH, range(3, top, 3, bottom)), color: C.primary },
        { name: 'Бюджет', ref: sheetRef(DASH, range(6, top, 6, bottom)), color: C.budget },
        { name: 'Накопленный баланс', ref: sheetRef(DASH, range(5, top, 5, bottom)), color: '3B82F6' },
      ],
    });
    row++;
  }

  // Accounts
  if (accountsList.length) {
    section('Движение по счетам');
    header(['Счёт', 'Поступления', 'Списания', 'Чистый поток', 'Расходы', 'Доходы', 'Переводы на счёт', 'Переводы со счёта']);
    const top = row;
    accountsList.forEach(acc => {
      const k = row + 1;
      dash.set(1, row, acc, S.tdBold);
      dash.formula(6, row, sumIfs(`${OP.type},"Доход"`, `${OP.acc},B${k}`), S.tdMoney);
      dash.formula(5, row, sumIfs(`${OP.type},"Расход"`, `${OP.acc},B${k}`), S.tdMoney);
      dash.formula(7, row, sumIfs(`${OP.type},"Перевод"`, `${OP.toAcc},B${k}`), S.tdMoney);
      dash.formula(8, row, sumIfs(`${OP.type},"Перевод"`, `${OP.acc},B${k}`), S.tdMoney);
      dash.formula(2, row, `G${k}+H${k}`, S.tdMoney);
      dash.formula(3, row, `F${k}+I${k}`, S.tdMoney);
      dash.formula(4, row, `C${k}-D${k}`, S.tdMoney);
      row++;
    });
    dash.whenFormula(range(4, top, 4, row - 1, false), `${ref(4, top)}<0`, redText);
    const slot = chartSlot(top - 2, Math.max(14, accountsList.length + 6));
    dash.charts.push({
      type: 'bar', title: 'Поступления и списания по счетам', from: [10, slot.from], to: [21, slot.to],
      categories: sheetRef(DASH, range(1, top, 1, row - 1)),
      series: [
        { name: 'Поступления', ref: sheetRef(DASH, range(2, top, 2, row - 1)), color: C.income },
        { name: 'Списания', ref: sheetRef(DASH, range(3, top, 3, row - 1)), color: C.primary },
      ],
    });
    row++;
  }

  // Weekdays
  section('Расходы по дням недели');
  header(['День', 'Расходы', 'Операций', 'Средний расход', 'Доля']);
  const wdTop = row;
  WEEKDAYS.forEach(d => {
    const k = row + 1;
    dash.set(1, row, d, S.tdBold);
    dash.formula(2, row, sumIfs(`${OP.type},"Расход"`, `${OP.weekday},B${k}`), S.tdMoney);
    dash.formula(3, row, `COUNTIFS(${OP.flag},1,${OP.type},"Расход",${OP.weekday},B${k})`, S.tdNum);
    dash.formula(4, row, `IF(D${k}=0,0,C${k}/D${k})`, S.tdMoney);
    dash.formula(5, row, `IF(${expCell}=0,0,C${k}/${expCell})`, S.tdPct);
    row++;
  });
  dash.dataBar(range(5, wdTop, 5, row - 1, false), 'FBBF24', 0);
  const wdSlot = chartSlot(wdTop - 2, 14);
  dash.charts.push({
    type: 'col', title: 'Расходы по дням недели', from: [10, wdSlot.from], to: [21, wdSlot.to],
    categories: sheetRef(DASH, range(1, wdTop, 1, row - 1)),
    series: [{ name: 'Расходы', ref: sheetRef(DASH, range(2, wdTop, 2, row - 1)), color: 'F59E0B' }],
  });
  row++;

  // Income by category
  const incomeCats = uniq(tx.filter(t => t.type === 'income').map(t => t.category));
  if (incomeCats.length) {
    section('Доходы по категориям');
    header(['Категория', 'Сумма', 'Доля']);
    const top = row;
    incomeCats.forEach(cat => {
      const k = row + 1;
      dash.set(1, row, cat, S.tdBold);
      dash.formula(2, row, sumIfs(`${OP.type},"Доход"`, `${OP.cat},B${k}`), S.tdMoney);
      dash.formula(3, row, `IF(${incCell}=0,0,C${k}/${incCell})`, S.tdPct);
      row++;
    });
    dash.dataBar(range(3, top, 3, row - 1, false), '4ADE80', 0, 1);
    row++;
  }

  // Top expenses
  section('10 крупнейших расходов');
  header(['Дата', 'Категория', 'Подкатегория', 'Счёт', 'Сумма', 'Заметка']);
  dash.merge(6, row - 1, 8, row - 1);
  dash.style(7, row - 1, 8, row - 1, S.th);
  for (let i = 1; i <= 10; i++) {
    const k = row + 1;
    const at = (c: number) => `INDEX(${sheetRef(OPS, range(c, 1, c, last))},MATCH($A${k},${OP.key},0))`;
    dash.formula(0, row, `IFERROR(LARGE(${OP.key},${i}),0)`);
    dash.formula(1, row, `IF($A${k}=0,"",${at(0)})`, S.tdDate);
    // `&""` keeps empty text cells empty instead of showing 0.
    dash.formula(2, row, `IF($A${k}=0,"",${at(5)}&"")`, S.td);
    dash.formula(3, row, `IF($A${k}=0,"",${at(6)}&"")`, S.td);
    dash.formula(4, row, `IF($A${k}=0,"",${at(7)}&"")`, S.td);
    dash.formula(5, row, `IF($A${k}=0,"",${at(9)})`, S.tdMoney);
    dash.formula(6, row, `IF($A${k}=0,"",${at(11)}&"")`, S.td);
    dash.style(7, row, 8, row, S.td);
    dash.merge(6, row, 8, row);
    row++;
  }
  row++;

  // Spending heat map: categories × the last 12 months
  if (months.length && cats.length) {
    // The heat map is wide: start it below the charts so they do not cover it.
    const hm = months.slice(-12);
    const lastChart = charts[charts.length - 1];
    if (lastChart && 2 + hm.length >= 10) row = Math.max(row, lastChart.to + 2);
    section('Расходы по категориям и месяцам');
    dash.set(1, row, 'Категория', S.th);
    hm.forEach((m, i) => dash.set(2 + i, row, monthLabel(m), S.th));
    dash.set(2 + hm.length, row, 'Итого', S.th);
    for (let c = 9; c <= 2 + hm.length; c++) dash.colWidths[c] = Math.max(dash.colWidths[c] ?? 0, 11);
    dash.rowHeights[row] = 30;
    row++;
    const top = row;
    cats.forEach(cat => {
      const k = row + 1;
      dash.set(1, row, cat, S.tdBold);
      hm.forEach((m, i) => dash.formula(2 + i, row, sumIfs(`${OP.type},"Расход"`, `${OP.cat},$B${k}`, `${OP.month},"${m}"`), S.tdNum));
      dash.formula(2 + hm.length, row, `SUM(${ref(2, row)}:${ref(1 + hm.length, row)})`, S.totMoney);
      row++;
    });
    dash.colorScale(range(2, top, 1 + hm.length, row - 1, false), 'FFFFFF', 'F87171');
    row++;
  }

  // Charts sit beside the tables; make sure the sheet is tall enough to show the last one.
  wb.activeSheet = 0;
  return wb.toBytes();
}
