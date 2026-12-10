// The Excel budget builder: a workbook the app makes from the user's categories and history, which
// the user fills in (on a computer or a phone) and loads back. Sheets: a guide, the parameters
// (period and categories), the budget by months, a summary with charts, the facts for 24 months
// and a hidden service sheet that tells the app how to read the file back.
import { Workbook, range, ref, sheetRef } from '../xlsx/writer';
import { readSheet, listSheets, Row } from '../xlsx/reader';
import { tr } from '../../i18n';

export const SERVICE_SHEET = '_service';
const MARK = 'MC_BUDGET_PLAN';
const VERSION = 2;

export type PlanMethod = 'manual' | 'avg3' | 'avg6' | 'avg12' | 'lastYear' | 'fixed';
const METHODS: PlanMethod[] = ['manual', 'avg3', 'avg6', 'avg12', 'lastYear', 'fixed'];
const methodLabel = (m: PlanMethod) => ({
  manual: tr('Вручную'),
  avg3: tr('Среднее за 3 мес'),
  avg6: tr('Среднее за 6 мес'),
  avg12: tr('Среднее за 12 мес'),
  lastYear: tr('Как год назад'),
  fixed: tr('Одна сумма каждый месяц'),
})[m];

export interface PlanCategory { parent: string; sub: string; mandatory?: boolean; dueDay?: number }
/** A category's amounts for the history months (aligned with PlanInput.factMonths). */
export interface PlanFact { name: string; isSub: boolean; months: number[] }
/** A pre-filled line of the budget sheet. */
export interface PlanLine { name: string; method: PlanMethod; pct?: number; amount?: number; values?: (number | null)[] }
export interface PlanSection {
  categories: PlanCategory[];
  /** Full names of the app's categories with their ids, so the file can be matched back. */
  ids: { name: string; id: string }[];
  facts: PlanFact[];
  lines: PlanLine[];
}
export interface PlanInput {
  currency: string;
  start: string;          // 'YYYY-MM'
  count: number;          // 1–12
  rounding: number;
  /** 24 months 'YYYY-MM', oldest first; the last one is the current, incomplete month. */
  factMonths: string[];
  /** Currencies offered for the plan, the main one first: label «KZT — Kazakhstani tenge» and
   *  how many main-currency units one unit is worth. */
  currencies: { code: string; label: string; factor: number }[];
  expense: PlanSection;
  income: PlanSection;
  generatedAt: string;
}

/** The name a category goes by in the file: «Parent › Sub» for a subcategory. */
export function fullName(parent: string, sub: string): string {
  const p = parent.trim();
  const s = sub.trim();
  return !p ? '' : s ? `${p} › ${s}` : p;
}

const C = {
  ink: '1F2937', muted: '6B7280', line: 'E5E7EB', head: '1E293B', sub: '475569',
  input: 'FFF7D6', inputLine: 'E9C46A', calc: 'F8FAFC',
  inc: '15803D', incBg: 'DCFCE7', exp: 'B91C1C', expBg: 'FEE2E2', accent: '0F766E', band: 'F1F5F9',
};
const MONEY = '#,##0;-#,##0;"–"';
const MONTH_FMT = 'mmm yyyy';
const MONTHS_COUNT = 12;
// Budget sheet columns.
const COL = { cat: 0, must: 1, sum12: 2, avg3: 3, avg6: 4, avg12: 5, method: 6, pct: 7, amount: 8, m0: 9, total: 21, perMonth: 22, vsAvg: 23, inTotal: 24, parent: 25, rank: 26 };
const HDR = 3;          // header row of the facts sheet
const BH = 2;           // header row of the budget sheet
const CAT0 = 10;        // first category row on the parameters sheet
const P_START = 2, P_COUNT = 3, P_END = 4, P_ROUND = 5, P_CUR = 6;
/** Where things are in files made by version 1 (1.7.0). */
const LAYOUT_V1 = { start: 3, count: 4, cat0: 11, bh: 3, cur: -1 };

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const dateOf = (key: string) => ({ date: `${key}-01` });

export function buildBudgetPlan(inp: PlanInput): Uint8Array {
  const wb = new Workbook();
  const st = wb.styles;
  const N = { guide: tr('Гайд'), params: tr('Параметры'), budget: tr('Бюджет'), summary: tr('Сводка'), facts: tr('Факт') };
  const guide = wb.addSheet(N.guide);
  const params = wb.addSheet(N.params);
  const budget = wb.addSheet(N.budget);
  const summary = wb.addSheet(N.summary);
  const facts = wb.addSheet(N.facts);
  const svc = wb.addSheet(SERVICE_SHEET);
  svc.hidden = true;
  svc.protect = true;
  const P = (r: string) => sheetRef(N.params, r);
  const B = (r: string) => sheetRef(N.budget, r);
  const F = (r: string) => sheetRef(N.facts, r);
  const SV = (r: string) => sheetRef(SERVICE_SHEET, r);

  const S = {
    title: st.add({ bold: true, size: 18, color: C.ink }),
    subtitle: st.add({ size: 10, italic: true, color: C.muted }),
    h2: st.add({ bold: true, size: 12, color: C.ink }),
    head: st.add({ bold: true, color: 'FFFFFF', fill: C.head, border: 'all', borderColor: C.head, h: 'center', v: 'center', wrap: true }),
    headLeft: st.add({ bold: true, color: 'FFFFFF', fill: C.head, border: 'all', borderColor: C.head, h: 'left', v: 'center', wrap: true }),
    headDate: st.add({ bold: true, color: 'FFFFFF', fill: C.head, border: 'all', borderColor: C.head, h: 'center', v: 'center', numFmt: MONTH_FMT }),
    group: st.add({ bold: true, size: 9, color: C.sub, fill: C.band, h: 'center', border: 'bottom', borderColor: 'CBD5E1' }),
    input: st.add({ fill: C.input, border: 'all', borderColor: C.inputLine }),
    inputCenter: st.add({ fill: C.input, border: 'all', borderColor: C.inputLine, h: 'center' }),
    inputMoney: st.add({ fill: C.input, border: 'all', borderColor: C.inputLine, numFmt: MONEY }),
    inputDate: st.add({ fill: C.input, border: 'all', borderColor: C.inputLine, numFmt: 'mmmm yyyy', h: 'center', bold: true }),
    calc: st.add({ fill: C.calc, border: 'all', borderColor: C.line, color: C.muted }),
    calcCenter: st.add({ fill: C.calc, border: 'all', borderColor: C.line, color: C.muted, h: 'center' }),
    calcMoney: st.add({ fill: C.calc, border: 'all', borderColor: C.line, color: C.muted, numFmt: MONEY }),
    calcDate: st.add({ fill: C.calc, border: 'all', borderColor: C.line, color: C.muted, numFmt: 'mmmm yyyy', h: 'center' }),
    calcPct: st.add({ fill: C.calc, border: 'all', borderColor: C.line, color: C.muted, numFmt: '+0%;-0%;0%', h: 'center' }),
    calcShare: st.add({ fill: C.calc, border: 'all', borderColor: C.line, color: C.muted, numFmt: '0%', h: 'center' }),
    planMoney: st.add({ fill: C.input, border: 'all', borderColor: C.inputLine, numFmt: MONEY }),
    sumMoney: st.add({ border: 'all', borderColor: C.line, numFmt: MONEY, bold: true }),
    label: st.add({ bold: true, color: C.ink, v: 'center' }),
    hint: st.add({ italic: true, color: C.muted, v: 'center' }),
    bandInc: st.add({ bold: true, color: C.inc, fill: C.incBg }),
    bandExp: st.add({ bold: true, color: C.exp, fill: C.expBg }),
    totalLabel: st.add({ bold: true, color: C.ink, fill: 'E2E8F0', border: 'top', borderColor: '64748B' }),
    totalMoney: st.add({ bold: true, color: C.ink, fill: 'E2E8F0', border: 'top', borderColor: '64748B', numFmt: MONEY }),
    totalSigned: st.add({ bold: true, color: C.ink, fill: 'E2E8F0', border: 'top', borderColor: '64748B', numFmt: '+0%;-0%;0%', h: 'center' }),
    totalPct: st.add({ bold: true, color: C.ink, fill: 'E2E8F0', border: 'top', borderColor: '64748B', numFmt: '0%', h: 'center' }),
    resultLabel: st.add({ bold: true, color: 'FFFFFF', fill: C.accent }),
    resultMoney: st.add({ bold: true, color: 'FFFFFF', fill: C.accent, numFmt: MONEY }),
    resultPct: st.add({ bold: true, color: C.accent, fill: 'CCFBF1', numFmt: '0%', h: 'center' }),
    resultPctLabel: st.add({ bold: true, color: C.accent, fill: 'CCFBF1' }),
    factName: st.add({ bold: true, color: C.ink, border: 'bottom', borderColor: C.line }),
    factSub: st.add({ color: C.sub, border: 'bottom', borderColor: C.line }),
    factMoney: st.add({ numFmt: MONEY, border: 'bottom', borderColor: C.line }),
    factSubMoney: st.add({ numFmt: MONEY, color: C.sub, border: 'bottom', borderColor: C.line }),
    factStat: st.add({ numFmt: MONEY, border: 'bottom', borderColor: C.line, fill: C.band, bold: true }),
    kpiLabel: st.add({ size: 9, bold: true, color: C.muted, fill: C.band, h: 'left', v: 'bottom' }),
    kpiValue: st.add({ size: 16, bold: true, color: C.ink, fill: C.band, numFmt: MONEY, h: 'left', v: 'top' }),
    kpiInc: st.add({ size: 16, bold: true, color: C.inc, fill: C.band, numFmt: MONEY, h: 'left', v: 'top' }),
    kpiExp: st.add({ size: 16, bold: true, color: C.exp, fill: C.band, numFmt: MONEY, h: 'left', v: 'top' }),
    kpiAcc: st.add({ size: 16, bold: true, color: C.accent, fill: C.band, numFmt: MONEY, h: 'left', v: 'top' }),
    text: st.add({ wrap: true, v: 'top', color: C.ink }),
    step: st.add({ bold: true, size: 12, color: 'FFFFFF', fill: C.accent, h: 'center', v: 'center' }),
  };
  const grey = st.dxf({ color: '94A3B8' });
  const offFill = st.dxf({ fill: 'F1F5F9', color: 'CBD5E1' });
  const red = st.dxf({ color: 'B91C1C', bold: true });
  const green = st.dxf({ color: '15803D', bold: true });
  const negFill = st.dxf({ fill: 'FEE2E2', color: 'B91C1C' });

  const yes = tr('Да');
  const no = tr('Нет');

  // ── Service sheet: what the app needs to read the file back ──────────────────────────────
  const expCats = inp.expense.categories;
  const incCats = inp.income.categories;
  const NE = expCats.length + 25;
  const NI = incCats.length + 15;
  const expCatRange = (col: number) => P(range(col, CAT0, col, CAT0 + NE - 1));
  const incCatRange = (col: number) => P(range(col, CAT0, col, CAT0 + NI - 1));
  svc.set(0, 0, MARK);
  svc.set(1, 0, VERSION);
  svc.set(3, 0, 'expense names'); svc.set(4, 0, 'expense ids');
  svc.set(5, 0, 'income names'); svc.set(6, 0, 'income ids');
  svc.set(8, 0, 'methods'); svc.set(9, 0, 'yes/no');
  inp.expense.ids.forEach((c, i) => { svc.set(3, i + 1, c.name); svc.set(4, i + 1, c.id); });
  inp.income.ids.forEach((c, i) => { svc.set(5, i + 1, c.name); svc.set(6, i + 1, c.id); });
  METHODS.forEach((m, i) => { svc.set(8, i + 1, methodLabel(m)); svc.set(10, i + 1, m); });
  svc.set(9, 1, yes); svc.set(9, 2, no);
  // Labels of the budget sheet's section rows: the app finds the sections by them.
  const LABELS = [tr('ДОХОДЫ'), tr('РАСХОДЫ'), tr('Итого доходы'), tr('Итого расходы')];
  svc.set(14, 0, 'sheets');
  svc.set(14, 1, N.params);
  svc.set(14, 2, N.budget);
  svc.set(12, 0, 'sections');
  LABELS.forEach((l, i) => svc.set(12, i + 1, l));
  // Layout, so later versions of the app can read this file.
  svc.set(16, 0, 'layout');
  [['start', P_START], ['count', P_COUNT], ['cat0', CAT0], ['bh', BH], ['cur', P_CUR]].forEach(([k, v], i) => { svc.set(16, i + 1, k); svc.set(17, i + 1, v); });
  // Currencies: label and worth in the main currency. The chosen one's factor converts the history.
  svc.set(18, 0, 'currencies'); svc.set(19, 0, 'factor');
  inp.currencies.forEach((c, i) => { svc.set(18, i + 1, c.label); svc.set(19, i + 1, c.factor); });
  const curList = SV(range(18, 1, 18, Math.max(inp.currencies.length, 1)));
  svc.set(20, 0, 'chosen factor');
  svc.formula(20, 1, `IFERROR(INDEX(${SV(range(19, 1, 19, Math.max(inp.currencies.length, 1)))},MATCH(${sheetRef(N.params, ref(2, P_CUR, true))},${curList},0)),1)`);
  const curK = SV(ref(20, 1, true));
  const methodList = SV(range(8, 1, 8, METHODS.length));
  const manualRef = SV(ref(8, 1, true));
  const yesRef = SV(ref(9, 1, true));
  const idCount = Math.max(inp.expense.ids.length, inp.income.ids.length, 1);

  // ── Parameters ────────────────────────────────────────────────────────────────────────────
  params.gridLines = false;
  params.tabColor = '0EA5E9';
  params.rowHeights[0] = 30;
  params.set(0, 0, tr('Параметры бюджета'), S.title);
  const paramRow = (row: number, label: string) => params.set(0, row, label, S.label).merge(0, row, 1, row);
  paramRow(P_START, tr('Первый месяц бюджета'));
  params.set(2, P_START, dateOf(inp.start), S.inputDate);
  params.note(2, P_START, tr('С какого месяца начинается бюджет. Впишите дату, например 01.01.2027.'), tr('Первый месяц'));
  paramRow(P_COUNT, tr('Сколько месяцев планируем'));
  params.set(2, P_COUNT, inp.count, S.inputCenter);
  params.note(2, P_COUNT, tr('Число от 1 до 12. На листе «Бюджет» появится столько же колонок с месяцами.'), tr('Длительность'));
  paramRow(P_END, tr('Последний месяц'));
  params.formula(2, P_END, `DATE(YEAR(${ref(2, P_START)}),MONTH(${ref(2, P_START)})+${ref(2, P_COUNT)}-1,1)`, S.calcDate);
  paramRow(P_ROUND, tr('Округлять расчёт до'));
  params.set(2, P_ROUND, inp.rounding, S.inputCenter);
  params.note(2, P_ROUND, tr('Суммы, которые файл считает сам (средние, «как год назад»), округляются до этого шага. Вписанные вручную не меняются.'), tr('Округление'));
  paramRow(P_CUR, tr('Валюта плана'));
  params.set(2, P_CUR, inp.currencies[0]?.label ?? '', S.inputCenter);
  params.merge(2, P_CUR, 3, P_CUR);
  params.style(3, P_CUR, 3, P_CUR, S.inputCenter);
  params.note(2, P_CUR, tr('В какой валюте составляете бюджет. История из приложения пересчитается по курсу, а при загрузке суммы переведутся в основную валюту приложения. Начните вводить код или название, чтобы быстро найти валюту.'), tr('Валюта плана'));
  params.colWidths = { 0: 21.6, 1: 17.1, 2: 20.9, 3: 13.9, 4: 9, 5: 15.5, 6: 3, 7: 17.5, 8: 16, 9: 21.2, 10: 15.5 };
  params.validations.push(
    { sqref: ref(2, P_START), type: 'date', operator: 'between', f1: '36526', f2: '73051', promptTitle: tr('Первый месяц'), prompt: tr('Дата начала бюджета, например 01.01.2027'), errorTitle: tr('Нужна дата'), error: tr('Впишите дату, например 01.01.2027') },
    { sqref: ref(2, P_COUNT), type: 'whole', operator: 'between', f1: '1', f2: '12', promptTitle: tr('Месяцев'), prompt: tr('От 1 до 12'), errorTitle: tr('От 1 до 12'), error: tr('Бюджет составляется на 1–12 месяцев') },
    { sqref: ref(2, P_ROUND), list: '"1,10,100,1000"', promptTitle: tr('Округление'), prompt: tr('Выберите шаг округления') },
    { sqref: ref(2, P_CUR), list: curList, errorTitle: tr('Валюта плана'), error: tr('Выберите валюту из списка') },
  );

  // Category tables: expenses on the left, income on the right.
  params.set(0, CAT0 - 2, tr('Категории расходов'), S.bandExp);
  params.style(1, CAT0 - 2, 5, CAT0 - 2, S.bandExp);
  params.set(7, CAT0 - 2, tr('Категории доходов'), S.bandInc);
  params.style(8, CAT0 - 2, 10, CAT0 - 2, S.bandInc);
  const expHead = [tr('Категория'), tr('Подкатегория'), tr('Название в бюджете'), tr('Обязательный платёж'), tr('День оплаты'), tr('Статус')];
  expHead.forEach((h, i) => params.set(i, CAT0 - 1, h, i >= 3 ? S.head : S.headLeft));
  [tr('Категория'), tr('Подкатегория'), tr('Название в бюджете'), tr('Статус')].forEach((h, i) => params.set(7 + i, CAT0 - 1, h, i === 3 ? S.head : S.headLeft));
  params.note(0, CAT0 - 1, tr('Категория верхнего уровня. Чтобы добавить новую, впишите название в пустую строку внизу таблицы — приложение создаст её при загрузке.'), tr('Категория'));
  params.note(1, CAT0 - 1, tr('Необязательно. Впишите подкатегорию, чтобы планировать её отдельно. Категория в этой строке — её родитель.'), tr('Подкатегория'));
  params.note(2, CAT0 - 1, tr('Так категория называется в списке на листе «Бюджет». Считается сама.'), tr('Название в бюджете'));
  params.note(3, CAT0 - 1, tr('«Да» — регулярный платёж (аренда, кредит, связь). Такие платежи приложение показывает в плане обязательных платежей.'), tr('Обязательный платёж'));
  params.note(4, CAT0 - 1, tr('Для обязательного платежа: до какого числа месяца нужно заплатить (1–31).'), tr('День оплаты'));
  params.note(5, CAT0 - 1, tr('«В приложении» — категория уже есть. «Новая» — будет создана при загрузке файла.'), tr('Статус'));
  params.note(7, CAT0 - 1, tr('Категории доходов: зарплата, подработка и т. п. Новые можно вписать в пустые строки.'), tr('Доходы'));
  params.freeze = { col: 0, row: CAT0 };

  const statusF = (nameCell: string, idsCol: number) =>
    `IF(${nameCell}="","",IF(COUNTIF(${SV(range(idsCol, 1, idsCol, idCount + 1))},${nameCell})>0,${q('✓ ' + tr('в приложении'))},${q('+ ' + tr('новая'))}))`;
  const fullF = (a: string, b: string) => `IF(TRIM(${a})="","",IF(TRIM(${b})="",TRIM(${a}),TRIM(${a})&" › "&TRIM(${b})))`;
  for (let i = 0; i < NE; i++) {
    const r = CAT0 + i;
    const c = expCats[i];
    params.set(0, r, c?.parent ?? '', c && !c.sub ? st.add({ fill: C.input, border: 'all', borderColor: C.inputLine, bold: true }) : S.input);
    params.set(1, r, c?.sub ?? '', S.input);
    params.formula(2, r, fullF(ref(0, r), ref(1, r)), S.calc);
    params.set(3, r, c ? (c.mandatory ? yes : no) : '', S.inputCenter);
    params.set(4, r, c?.dueDay ?? '', S.inputCenter);
    params.formula(5, r, statusF(ref(2, r), 3), S.calcCenter);
    params.formula(14, r, `IF(TRIM(${ref(1, r)})="","",TRIM(${ref(0, r)}))`);
  }
  for (let i = 0; i < NI; i++) {
    const r = CAT0 + i;
    const c = incCats[i];
    params.set(7, r, c?.parent ?? '', c && !c.sub ? st.add({ fill: C.input, border: 'all', borderColor: C.inputLine, bold: true }) : S.input);
    params.set(8, r, c?.sub ?? '', S.input);
    params.formula(9, r, fullF(ref(7, r), ref(8, r)), S.calc);
    params.formula(10, r, statusF(ref(9, r), 5), S.calcCenter);
    params.formula(15, r, `IF(TRIM(${ref(8, r)})="","",TRIM(${ref(7, r)}))`);
  }
  params.hiddenCols.add(14).add(15);
  const lastE = CAT0 + NE - 1;
  const lastI = CAT0 + NI - 1;
  params.validations.push(
    { sqref: range(3, CAT0, 3, lastE, false), list: SV(range(9, 1, 9, 2)), promptTitle: tr('Обязательный платёж'), prompt: tr('Да — регулярный платёж с днём оплаты') },
    { sqref: range(4, CAT0, 4, lastE, false), type: 'whole', operator: 'between', f1: '1', f2: '31', promptTitle: tr('День оплаты'), prompt: tr('Число месяца, 1–31'), errorTitle: tr('День оплаты'), error: tr('Число от 1 до 31') },
  );
  params.whenFormula(range(5, CAT0, 5, lastE, false), `LEFT(${ref(5, CAT0)},1)="+"`, green);
  params.whenFormula(range(10, CAT0, 10, lastI, false), `LEFT(${ref(10, CAT0)},1)="+"`, green);

  // ── Budget ────────────────────────────────────────────────────────────────────────────────
  budget.gridLines = false;
  budget.tabColor = '10B981';
  budget.rowHeights[0] = 30;
  budget.set(0, 0, tr('Бюджет по месяцам'), S.title);
  const groups: [number, number, string][] = [
    [COL.sum12, COL.avg12, tr('ИСТОРИЯ ИЗ ПРИЛОЖЕНИЯ')],
    [COL.method, COL.amount, tr('РАСЧЁТ')],
    [COL.m0, COL.m0 + MONTHS_COUNT - 1, tr('ПЛАН ПО МЕСЯЦАМ')],
    [COL.total, COL.vsAvg, tr('ИТОГ')],
  ];
  for (const [c1, c2, t] of groups) { budget.set(c1, BH - 1, t, S.group); budget.style(c1 + 1, BH - 1, c2, BH - 1, S.group); budget.merge(c1, BH - 1, c2, BH - 1); }
  const head: [number, string, string][] = [
    [COL.cat, tr('Категория'), tr('Выберите категорию из списка. Список берётся с листа «Параметры»: чтобы добавить новую, впишите её туда.')],
    [COL.must, tr('Обяз.'), tr('● — обязательный платёж (отмечается на листе «Параметры»).')],
    [COL.sum12, tr('Факт за 12 мес'), tr('Сколько всего ушло (или пришло) по категории за последние 12 полных месяцев.')],
    [COL.avg3, tr('Среднее 3 мес'), tr('Среднее в месяц за последние 3 полных месяца.')],
    [COL.avg6, tr('Среднее 6 мес'), tr('Среднее в месяц за последние 6 полных месяцев.')],
    [COL.avg12, tr('Среднее 12 мес'), tr('Среднее в месяц за последние 12 полных месяцев.')],
    [COL.method, tr('Как заполнить'), tr('Способ расчёта месяцев: среднее за 3/6/12 мес, как в том же месяце год назад, одна сумма каждый месяц или вручную. Подробнее — на листе «Гайд».')],
    [COL.pct, tr('Поправка, %'), tr('Увеличить или уменьшить расчёт на процент: 10 — на 10% больше, -5 — на 5% меньше. Действует на средние и «как год назад».')],
    [COL.amount, tr('Сумма в месяц'), tr('Для способа «Одна сумма каждый месяц»: эта сумма ставится во все месяцы.')],
    [COL.total, tr('Итого за период'), tr('Сумма плана по всем месяцам.')],
    [COL.perMonth, tr('В среднем в месяц'), tr('Итог, делённый на число месяцев.')],
    [COL.vsAvg, tr('К среднему 12 мес'), tr('На сколько план в среднем больше (+) или меньше (−) вашего среднего за 12 месяцев.')],
  ];
  for (const [c, t, n] of head) { budget.set(c, BH, t, c === COL.cat ? S.headLeft : S.head); budget.note(c, BH, n, t); }
  budget.rowHeights[BH] = 34;
  const startRef = P(ref(2, P_START, true));
  const countRef = P(ref(2, P_COUNT, true));
  for (let i = 0; i < MONTHS_COUNT; i++) {
    budget.formula(COL.m0 + i, BH, `IF(${i}<N(${countRef}),DATE(YEAR(${startRef}),MONTH(${startRef})+${i},1),"")`, S.headDate);
  }
  budget.note(COL.m0, BH, tr('Месяцы плана. Жёлтые ячейки считаются по способу из колонки «Как заполнить»; впишите своё число — оно заменит расчёт. Пусто или 0 — бюджета на месяц нет.'), tr('План по месяцам'));
  budget.freeze = { col: 1, row: BH + 1 };
  budget.colWidths = { [COL.cat]: 22.7, [COL.must]: 6, [COL.sum12]: 10.5, [COL.avg3]: 9.9, [COL.avg6]: 9.9, [COL.avg12]: 10.9, [COL.method]: 24, [COL.pct]: 10, [COL.amount]: 10.6, [COL.total]: 11.6, [COL.perMonth]: 11.6, [COL.vsAvg]: 12 };
  for (let i = 0; i < MONTHS_COUNT; i++) budget.colWidths[COL.m0 + i] = 10.5;
  budget.hiddenCols.add(COL.inTotal).add(COL.parent).add(COL.rank);
  const hdrRef = (c: number) => `${ref(c, BH).replace(/(\d+)$/, '$$$1')}`;   // e.g. J$4

  const FH = HDR;   // facts header row
  const factRows = { expense: { first: 0, last: 0, total: 0 }, income: { first: 0, last: 0, total: 0 } };
  // Facts layout is fixed before the budget formulas refer to it.
  const F0 = FH + 1;
  factRows.expense.first = F0;
  factRows.expense.last = F0 + Math.max(inp.expense.facts.length, 1) - 1;
  factRows.expense.total = factRows.expense.last + 1;
  factRows.income.first = factRows.expense.total + 3;
  factRows.income.last = factRows.income.first + Math.max(inp.income.facts.length, 1) - 1;
  factRows.income.total = factRows.income.last + 1;
  const FM0 = 6;   // first month column on the facts sheet
  const FMN = FM0 + inp.factMonths.length - 1;

  const section = (kind: 'income' | 'expense', top: number) => {
    const sec = kind === 'income' ? inp.income : inp.expense;
    const n = sec.lines.length + (kind === 'income' ? 4 : 12);
    budget.set(0, top, kind === 'income' ? tr('ДОХОДЫ') : tr('РАСХОДЫ'), kind === 'income' ? S.bandInc : S.bandExp);
    budget.style(1, top, COL.vsAvg, top, kind === 'income' ? S.bandInc : S.bandExp);
    const first = top + 1;
    const last = first + n - 1;
    const fr = factRows[kind];
    const fKey = F(range(0, fr.first, 0, fr.last));
    const fStat = (c: number) => F(range(c, fr.first, c, fr.last));
    const fMonths = F(range(FM0, fr.first, FMN, fr.last));
    const fHdr = F(range(FM0, FH, FMN, FH));
    const namesCol = kind === 'income' ? 9 : 2;
    const parentCol = kind === 'income' ? 15 : 14;
    const pNames = kind === 'income' ? incCatRange(namesCol) : expCatRange(namesCol);
    const pParents = kind === 'income' ? incCatRange(parentCol) : expCatRange(parentCol);
    for (let i = 0; i < n; i++) {
      const r = first + i;
      const R = r + 1;
      const line = sec.lines[i];
      const A = `$A${R}`;
      budget.set(COL.cat, r, line?.name ?? '', st.add({ fill: C.input, border: 'all', borderColor: C.inputLine, bold: !!line && !line.name.includes('›') }));
      if (kind === 'expense') {
        budget.formula(COL.must, r, `IF(${A}="","",IF(IFERROR(INDEX(${expCatRange(3)},MATCH(${A},${pNames},0)),"")=${yesRef},"●",""))`, S.calcCenter);
      } else budget.set(COL.must, r, '', S.calcCenter);
      ([[COL.sum12, 2], [COL.avg3, 3], [COL.avg6, 4], [COL.avg12, 5]] as const).forEach(([c, fc]) =>
        budget.formula(c, r, `IF(${A}="","",IFERROR(INDEX(${fStat(fc)},MATCH(${A},${fKey},0))/${curK},0))`, S.calcMoney));
      budget.set(COL.method, r, line ? methodLabel(line.method) : '', S.input);
      budget.set(COL.pct, r, line?.pct ?? '', S.inputCenter);
      budget.set(COL.amount, r, line?.amount ?? '', S.inputMoney);
      const k = `(1+IF(ABS(N($H${R}))>=1,N($H${R})/100,N($H${R})))`;
      const rnd = `MAX(1,N(${P(ref(2, P_ROUND, true))}))`;
      for (let m = 0; m < MONTHS_COUNT; m++) {
        const c = COL.m0 + m;
        const M = hdrRef(c);
        const preset = line?.values?.[m];
        if (preset !== undefined && preset !== null && m < inp.count) { budget.set(c, r, preset, S.planMoney); continue; }
        const lastYear = `IFERROR(INDEX(${fMonths},MATCH(${A},${fKey},0),MATCH(DATE(YEAR(${M}),MONTH(${M})-12,1),${fHdr},0))/${curK},0)`;
        budget.formula(c, r,
          `IFERROR(IF(OR(${A}="",${M}="",$G${R}=${manualRef}),"",` +
          `ROUND(CHOOSE(MATCH($G${R},${methodList},0),0,$D${R}*${k},$E${R}*${k},$F${R}*${k},${lastYear}*${k},N($I${R}))/${rnd},0)*${rnd}),"")`,
          S.planMoney);
      }
      budget.formula(COL.total, r, `IF(${A}="","",SUM(${range(COL.m0, r, COL.m0 + MONTHS_COUNT - 1, r, false)}))`, S.sumMoney);
      budget.formula(COL.perMonth, r, `IF(OR(${A}="",N(${countRef})=0),"",${ref(COL.total, r)}/N(${countRef}))`, S.calcMoney);
      budget.formula(COL.vsAvg, r, `IF(OR(${A}="",N($F${R})=0),"",${ref(COL.perMonth, r)}/$F${R}-1)`, S.calcPct);
      budget.formula(COL.parent, r, `IF(${A}="","",IFERROR(INDEX(${pParents},MATCH(${A},${pNames},0)),""))`);
      budget.formula(COL.inTotal, r, `IF(${A}="",0,IF($Z${R}="",1,IF(COUNTIF(${range(0, first, 0, last)},$Z${R})>0,0,1)))`);
      // For the summary's largest spending: the total, made unique by the row number.
      if (kind === 'expense') budget.formula(COL.rank, r, `IF(AND(${A}<>"",$Y${R}=1,N($V${R})>0),N($V${R})+ROW()/1000000,0)`);
    }
    budget.validations.push(
      { sqref: range(COL.cat, first, COL.cat, last, false), list: kind === 'income' ? incCatRange(9) : expCatRange(2), promptTitle: tr('Категория'), prompt: tr('Выберите из списка. Новые категории добавляются на листе «Параметры».') },
      { sqref: range(COL.method, first, COL.method, last, false), list: methodList, promptTitle: tr('Как заполнить'), prompt: tr('Способ расчёта месяцев. «Вручную» — впишите суммы сами.') },
      { sqref: range(COL.pct, first, COL.pct, last, false), type: 'decimal', operator: 'between', f1: '-100', f2: '1000', promptTitle: tr('Поправка, %'), prompt: tr('Например 10 — на 10% больше, -5 — на 5% меньше'), errorTitle: tr('Поправка, %'), error: tr('Впишите число процентов, например 10 или -5') },
      { sqref: range(COL.m0, first, COL.m0 + MONTHS_COUNT - 1, last, false), type: 'decimal', operator: 'greaterThanOrEqual', f1: '0', errorStyle: 'warning', errorTitle: tr('Сумма'), error: tr('Сумма должна быть числом не меньше 0') },
    );
    // A subcategory whose parent is planned too is already inside the parent's amount: shown grey.
    budget.whenFormula(range(COL.cat, first, COL.vsAvg, last, false), `AND($A${first + 1}<>"",$Y${first + 1}=0)`, grey);
    if (kind === 'expense') {
      budget.whenFormula(range(COL.vsAvg, first, COL.vsAvg, last, false), `AND(ISNUMBER($X${first + 1}),$X${first + 1}>0.1)`, red);
      budget.whenFormula(range(COL.vsAvg, first, COL.vsAvg, last, false), `AND(ISNUMBER($X${first + 1}),$X${first + 1}<-0.1)`, green);
    }
    // Totals: subcategories inside a planned parent are left out, so nothing counts twice.
    const total = last + 1;
    budget.set(0, total, kind === 'income' ? tr('Итого доходы') : tr('Итого расходы'), S.totalLabel);
    budget.style(1, total, COL.method - 1, total, S.totalMoney);
    for (const c of [COL.sum12, COL.avg3, COL.avg6, COL.avg12]) {
      budget.formula(c, total, `SUMPRODUCT(${range(c, first, c, last)},${range(COL.inTotal, first, COL.inTotal, last)})`, S.totalMoney);
    }
    budget.style(COL.method, total, COL.amount, total, S.totalMoney);
    for (let m = 0; m < MONTHS_COUNT; m++) {
      const c = COL.m0 + m;
      budget.formula(c, total, `IF(${hdrRef(c)}="","",SUMPRODUCT(${range(c, first, c, last)},${range(COL.inTotal, first, COL.inTotal, last)}))`, S.totalMoney);
    }
    budget.formula(COL.total, total, `SUM(${range(COL.m0, total, COL.m0 + MONTHS_COUNT - 1, total, false)})`, S.totalMoney);
    budget.formula(COL.perMonth, total, `IF(N(${countRef})=0,"",${ref(COL.total, total)}/N(${countRef}))`, S.totalMoney);
    budget.formula(COL.vsAvg, total, `IF(N(${ref(COL.avg12, total)})=0,"",${ref(COL.perMonth, total)}/${ref(COL.avg12, total)}-1)`, S.totalSigned);
    return { first, last, total };
  };
  const inc = section('income', BH + 1);
  const exp = section('expense', inc.total + 2);
  const mustRow = exp.total + 1;
  const balRow = mustRow + 2;
  const rateRow = balRow + 1;
  budget.set(0, mustRow, tr('в т. ч. обязательные платежи'), S.hint);
  budget.note(0, mustRow, tr('Часть расходов, отмеченная как обязательные платежи.'), tr('Обязательные'));
  budget.set(0, balRow, tr('Остаток (доходы − расходы)'), S.resultLabel);
  budget.style(1, balRow, COL.amount, balRow, S.resultLabel);
  budget.note(0, balRow, tr('Сколько остаётся после всех запланированных расходов. Красный — расходы больше доходов.'), tr('Остаток'));
  budget.set(0, rateRow, tr('Норма сбережений'), S.resultPctLabel);
  budget.style(1, rateRow, COL.amount, rateRow, S.resultPctLabel);
  budget.note(0, rateRow, tr('Какая доля дохода остаётся. Хороший ориентир — от 10–20%.'), tr('Норма сбережений'));
  for (let m = 0; m <= MONTHS_COUNT; m++) {
    const c = m === MONTHS_COUNT ? COL.total : COL.m0 + m;
    const guard = m === MONTHS_COUNT ? '' : `${hdrRef(c)}="",`;
    const R = (row: number) => ref(c, row);
    budget.formula(c, mustRow, m === MONTHS_COUNT
      ? `SUM(${range(COL.m0, mustRow, COL.m0 + MONTHS_COUNT - 1, mustRow, false)})`
      : `IF(${hdrRef(c)}="","",SUMPRODUCT(${range(c, exp.first, c, exp.last)},${range(COL.inTotal, exp.first, COL.inTotal, exp.last)},--(${range(COL.must, exp.first, COL.must, exp.last)}="●")))`, S.calcMoney);
    budget.formula(c, balRow, `IF(OR(${guard}${R(inc.total)}=""),"",N(${R(inc.total)})-N(${R(exp.total)}))`, S.resultMoney);
    budget.formula(c, rateRow, `IF(OR(${guard}N(${R(inc.total)})=0),"",(N(${R(inc.total)})-N(${R(exp.total)}))/N(${R(inc.total)}))`, S.resultPct);
  }
  budget.whenFormula(range(COL.m0, balRow, COL.total, balRow, false), `AND(ISNUMBER(${ref(COL.m0, balRow)}),${ref(COL.m0, balRow)}<0)`, negFill);
  // Months past the chosen period are greyed out.
  budget.whenFormula(range(COL.m0, BH + 1, COL.m0 + MONTHS_COUNT - 1, rateRow, false), `${ref(COL.m0, BH).replace(/(\d+)$/, '$$$1')}=""`, offFill);

  // ── Facts ─────────────────────────────────────────────────────────────────────────────────
  facts.gridLines = false;
  facts.tabColor = '94A3B8';
  facts.rowHeights[0] = 30;
  facts.set(0, 0, tr('Факт за 24 месяца'), S.title);
  facts.set(0, 1, tr('По операциям из приложения, в {v0}. Последний месяц — текущий, он ещё не закончился; средние считаются по полным месяцам.', { v0: inp.currency }), S.subtitle);
  [tr('Категория'), tr('Тип'), tr('Сумма за 12 мес'), tr('Среднее 3 мес'), tr('Среднее 6 мес'), tr('Среднее 12 мес')]
    .forEach((h, i) => facts.set(i, HDR, h, i === 0 ? S.headLeft : S.head));
  inp.factMonths.forEach((m, i) => facts.set(FM0 + i, HDR, dateOf(m), S.headDate));
  facts.rowHeights[HDR] = 32;
  facts.freeze = { col: 2, row: HDR + 1 };
  facts.colWidths = { 0: 22.7, 1: 9, 2: 12.7, 3: 12, 4: 12, 5: 12 };
  for (let i = 0; i < inp.factMonths.length; i++) facts.colWidths[FM0 + i] = 11;
  const done = inp.factMonths.length - 1;   // the current month is not complete
  const avg = (v: number[], n: number) => v.slice(Math.max(0, done - n), done).reduce((s, x) => s + x, 0) / n;
  const writeFacts = (kind: 'income' | 'expense') => {
    const fr = factRows[kind];
    const list = (kind === 'income' ? inp.income : inp.expense).facts;
    const typeLabel = kind === 'income' ? tr('Доход') : tr('Расход');
    list.forEach((f, i) => {
      const r = fr.first + i;
      facts.set(0, r, f.name, f.isSub ? S.factSub : S.factName);
      facts.set(1, r, typeLabel, f.isSub ? S.factSub : S.factName);
      facts.set(2, r, Math.round(avg(f.months, 12) * 12), S.factStat);
      facts.set(3, r, Math.round(avg(f.months, 3)), S.factStat);
      facts.set(4, r, Math.round(avg(f.months, 6)), S.factStat);
      facts.set(5, r, Math.round(avg(f.months, 12)), S.factStat);
      f.months.forEach((v, k) => facts.set(FM0 + k, r, Math.round(v), f.isSub ? S.factSubMoney : S.factMoney));
    });
    facts.set(0, fr.total, kind === 'income' ? tr('Итого доходы') : tr('Итого расходы'), S.totalLabel);
    facts.style(1, fr.total, 1, fr.total, S.totalLabel);
    // Parents already include their subcategories.
    const top = list.filter(f => !f.isSub);
    for (let c = 2; c <= FMN; c++) {
      const vals = top.map(f => c < FM0
        ? [0, 0, avg(f.months, 12) * 12, avg(f.months, 3), avg(f.months, 6), avg(f.months, 12)][c]
        : f.months[c - FM0]);
      facts.set(c, fr.total, Math.round(vals.reduce((s, x) => s + x, 0)), S.totalMoney);
    }
  };
  facts.set(0, HDR, tr('Категория'), S.headLeft);
  writeFacts('expense');
  writeFacts('income');
  facts.colorScale(range(FM0, factRows.expense.first, FMN - 1, factRows.expense.last, false), 'FFFFFF', 'FCA5A5');
  facts.colorScale(range(FM0, factRows.income.first, FMN - 1, factRows.income.last, false), 'FFFFFF', '86EFAC');

  // ── Summary: a dark dashboard ─────────────────────────────────────────────────────────────
  // Grid: margin A, four cards of 4 columns with narrow gaps (F, K, P), margin U.
  // Big panels: left B–J, right L–T. Hidden helper columns from W on feed the charts.
  summary.gridLines = false;
  summary.tabColor = '1E3A8A';
  const D = { bg: '0B1E3D', panel: '112A52', head: '1B3A6B', line: '1F3B66', ink: 'E6EEFF', muted: '8FA3C7',
    inc: '34D399', exp: 'F87171', acc: '38BDF8', must: 'FBBF24', violet: 'A78BFA' };
  const ds = (spec: Parameters<typeof st.add>[0]) => st.add({ fill: D.panel, color: D.ink, ...spec });
  const DS = {
    bg: st.add({ fill: D.bg }),
    panel: st.add({ fill: D.panel }),
    title: st.add({ fill: D.bg, color: 'FFFFFF', bold: true, size: 20, v: 'center' }),
    period: st.add({ fill: D.bg, color: D.muted, h: 'right', v: 'center', size: 11 }),
    panelTitle: ds({ bold: true, size: 12, v: 'center' }),
    kpiLabel: ds({ color: D.muted, size: 10, v: 'bottom' }),
    kpi: (color: string) => ds({ color, bold: true, size: 20, numFmt: MONEY, h: 'left', v: 'center' }),
    kpiSub: ds({ color: D.muted, size: 9, v: 'top' }),
    gauge: (color: string) => ds({ color, bold: true, size: 18, numFmt: '0%', h: 'center', v: 'center' }),
    gaugeCap: ds({ color: D.muted, size: 9, h: 'center', v: 'top', wrap: true }),
    rankName: ds({ color: D.ink, v: 'center' }),
    rankBar: ds({ numFmt: ';;;', v: 'center', size: 6 }),
    rankSum: ds({ color: D.ink, bold: true, numFmt: MONEY, h: 'right', v: 'center' }),
    rankPct: ds({ color: D.muted, numFmt: '0%', h: 'right', v: 'center' }),
    th: st.add({ fill: D.head, color: 'C9D6F0', bold: true, size: 9, h: 'center', v: 'center', wrap: true }),
    thLeft: st.add({ fill: D.head, color: 'C9D6F0', bold: true, size: 9, h: 'left', v: 'center' }),
    td: ds({ border: 'bottom', borderColor: D.line, v: 'center', bold: true }),
    tdMoney: ds({ border: 'bottom', borderColor: D.line, numFmt: MONEY, v: 'center' }),
    tdMuted: ds({ border: 'bottom', borderColor: D.line, numFmt: MONEY, color: D.muted, v: 'center' }),
    tdPct: ds({ border: 'bottom', borderColor: D.line, numFmt: '0%', h: 'center', v: 'center' }),
    tdSigned: ds({ border: 'bottom', borderColor: D.line, numFmt: '+0%;-0%;0%', h: 'center', v: 'center' }),
    tt: ds({ bold: true, border: 'top', borderColor: '3B5B8F', v: 'center' }),
    ttMoney: ds({ bold: true, border: 'top', borderColor: '3B5B8F', numFmt: MONEY, v: 'center' }),
    ttPct: ds({ bold: true, border: 'top', borderColor: '3B5B8F', numFmt: '0%', h: 'center', v: 'center' }),
    ttSigned: ds({ bold: true, border: 'top', borderColor: '3B5B8F', numFmt: '+0%;-0%;0%', h: 'center', v: 'center' }),
    helper: st.add({}),
  };
  const dGreen = st.dxf({ color: D.inc });
  const dRed = st.dxf({ color: D.exp });
  const W = 20;                                            // last visible column (U)
  summary.colWidths = { 0: 2, [W]: 2 };
  for (let c = 1; c < W; c++) summary.colWidths[c] = [5, 10, 15].includes(c) ? 1.5 : 10.5;
  const H = { dates: 22, incLY: 23, g1: 24, g2: 25, g3: 26, g4: 27, topName: 28, topSum: 29 };   // hidden helpers (W…)
  // Bars of the largest spending sit on every other row: one sqref with several ranges.
  const sheetRefLocal = (c: number, r0: number, n: number) => Array.from({ length: n }, (_, k) => ref(c, r0 + k * 2)).join(' ');
  for (const c of Object.values(H)) summary.hiddenCols.add(c);
  const LAST_ROW = 52;
  summary.style(0, 0, W, LAST_ROW, DS.bg);
  const panel = (c1: number, r1: number, c2: number, r2: number, title?: string) => {
    summary.style(c1, r1, c2, r2, DS.panel);
    if (title) { summary.set(c1, r1, title, DS.panelTitle); summary.rowHeights[r1] = 24; }
  };
  const SR = (c: number, r1: number, r2: number) => sheetRef(N.summary, range(c, r1, c, r2));

  // Month table (left, rows 36–50): the data for everything above. Its columns skip the narrow gap column F.
  const T0 = 38;
  const TT = T0 + MONTHS_COUNT;
  const TR = TT + 1;
  const TC = { month: 1, inc: 2, exp: 3, must: 4, bal: 6, rate: 7, ly: 8, vsLy: 9 };
  const L = (c: number) => ref(c, 0).replace(/\d+$/, '');   // column letter
  const shortMonths = [tr('янв'), tr('фев'), tr('мар'), tr('апр'), tr('май'), tr('июн'), tr('июл'), tr('авг'), tr('сен'), tr('окт'), tr('ноя'), tr('дек')];
  const fExpTotal = F(range(FM0, factRows.expense.total, FMN, factRows.expense.total));
  const fIncTotal = F(range(FM0, factRows.income.total, FMN, factRows.income.total));
  const fHdrAll = F(range(FM0, HDR, FMN, HDR));
  const bRow = (row: number) => B(range(COL.m0, row, COL.m0 + MONTHS_COUNT - 1, row));
  const ly = (src: string, R: number) => `IFERROR(INDEX(${src},MATCH(DATE(YEAR($W${R}),MONTH($W${R})-12,1),${fHdrAll},0))/${curK},"")`;
  panel(1, T0 - 2, 9, TR, tr('По месяцам'));
  const sHead: [number, string][] = [[TC.month, tr('Месяц')], [TC.inc, tr('Доходы')], [TC.exp, tr('Расходы')], [TC.must, tr('в т. ч. обязательные')],
    [TC.bal, tr('Остаток')], [TC.rate, tr('Норма сбережений')], [TC.ly, tr('Расходы год назад')], [TC.vsLy, tr('К прошлому году')]];
  summary.style(1, T0 - 1, 9, T0 - 1, DS.th);
  for (const [c, h] of sHead) summary.set(c, T0 - 1, h, c === TC.month ? DS.thLeft : DS.th);
  summary.rowHeights[T0 - 1] = 40;
  summary.note(TC.ly, T0 - 1, tr('Расходы в том же месяце год назад — по данным приложения.'), tr('Год назад'));
  summary.note(TC.vsLy, T0 - 1, tr('На сколько план расходов больше (+) или меньше (−), чем год назад.'), tr('К прошлому году'));
  const X = (c: number, R: number) => `${L(c)}${R}`;
  for (let i = 0; i < MONTHS_COUNT; i++) {
    const r = T0 + i;
    const R = r + 1;
    summary.style(1, r, 9, r, DS.tdMoney);
    summary.formula(H.dates, r, `INDEX(${bRow(BH)},${i + 1})`);
    summary.formula(TC.month, r, `IF($W${R}="","",CHOOSE(MONTH($W${R}),${shortMonths.map(q).join(',')})&" "&YEAR($W${R}))`, DS.td);
    summary.formula(TC.inc, r, `IF($W${R}="","",N(INDEX(${bRow(inc.total)},${i + 1})))`, DS.tdMoney);
    summary.formula(TC.exp, r, `IF($W${R}="","",N(INDEX(${bRow(exp.total)},${i + 1})))`, DS.tdMoney);
    summary.formula(TC.must, r, `IF($W${R}="","",N(INDEX(${bRow(mustRow)},${i + 1})))`, DS.tdMuted);
    summary.formula(TC.bal, r, `IF($W${R}="","",${X(TC.inc, R)}-${X(TC.exp, R)})`, DS.tdMoney);
    summary.formula(TC.rate, r, `IF(OR($W${R}="",N(${X(TC.inc, R)})=0),"",${X(TC.bal, R)}/${X(TC.inc, R)})`, DS.tdPct);
    summary.formula(TC.ly, r, `IF($W${R}="","",${ly(fExpTotal, R)})`, DS.tdMuted);
    summary.formula(TC.vsLy, r, `IF(OR($W${R}="",N(${X(TC.ly, R)})=0),"",${X(TC.exp, R)}/${X(TC.ly, R)}-1)`, DS.tdSigned);
    summary.formula(H.incLY, r, `IF($W${R}="","",${ly(fIncTotal, R)})`);
  }
  summary.style(1, TT, 9, TT, DS.tt);
  summary.set(TC.month, TT, tr('Итого'), DS.tt);
  for (const c of [TC.inc, TC.exp, TC.must, TC.bal, TC.ly]) summary.formula(c, TT, `SUM(${range(c, T0, c, TT - 1, false)})`, DS.ttMoney);
  summary.formula(TC.rate, TT, `IF(N(${X(TC.inc, TR)})=0,"",${X(TC.bal, TR)}/${X(TC.inc, TR)})`, DS.ttPct);
  summary.formula(TC.vsLy, TT, `IF(N(${X(TC.ly, TR)})=0,"",${X(TC.exp, TR)}/${X(TC.ly, TR)}-1)`, DS.ttSigned);
  summary.formula(H.incLY, TT, `SUM(${range(H.incLY, T0, H.incLY, TT - 1, false)})`);
  summary.whenFormula(range(TC.bal, T0, TC.bal, TT, false), `AND(ISNUMBER(${X(TC.bal, T0 + 1)}),${X(TC.bal, T0 + 1)}<0)`, dRed);
  summary.whenFormula(range(TC.vsLy, T0, TC.vsLy, TT, false), `AND(ISNUMBER(${X(TC.vsLy, T0 + 1)}),${X(TC.vsLy, T0 + 1)}>0.05)`, dRed);
  summary.whenFormula(range(TC.vsLy, T0, TC.vsLy, TT, false), `AND(ISNUMBER(${X(TC.vsLy, T0 + 1)}),${X(TC.vsLy, T0 + 1)}<-0.05)`, dGreen);
  const tot = (c: number) => ref(c, TT, true);

  // Title and period.
  summary.rowHeights[0] = 38;
  summary.set(1, 0, tr('Сводка бюджета'), DS.title);
  summary.formula(11, 0, `${L(TC.month)}${T0 + 1}&" — "&INDEX(${range(TC.month, T0, TC.month, TT - 1)},MAX(1,MIN(12,N(${sheetRef(N.params, ref(2, P_COUNT, true))}))))`, DS.period);
  summary.merge(11, 0, 19, 0);
  summary.rowHeights[1] = 8;

  // KPI cards (rows 2–5).
  const pctText = (v: string) => `TEXT(${v},"+0%;-0%;0%")`;
  const cards: [number, string, string, string, string][] = [
    [1, tr('Доходы за период'), tot(TC.inc), D.inc, `IF(N(${tot(H.incLY)})=0,"",${q(tr('к прошлому году') + ' ')}&${pctText(`${tot(TC.inc)}/${tot(H.incLY)}-1`)})`],
    [6, tr('Расходы за период'), tot(TC.exp), D.exp, `IF(N(${tot(TC.ly)})=0,"",${q(tr('к прошлому году') + ' ')}&${pctText(`${tot(TC.exp)}/${tot(TC.ly)}-1`)})`],
    [11, tr('Остаток'), tot(TC.bal), D.acc, `IF(N(${tot(TC.inc)})=0,"",${q(tr('норма сбережений') + ' ')}&TEXT(${tot(TC.bal)}/${tot(TC.inc)},"0%"))`],
    [16, tr('Обязательные платежи'), tot(TC.must), D.must, `IF(N(${tot(TC.exp)})=0,"",${q(tr('доля в расходах') + ' ')}&TEXT(${tot(TC.must)}/${tot(TC.exp)},"0%"))`],
  ];
  for (const [c, label, src, color, sub] of cards) {
    panel(c, 2, c + 3, 5);
    summary.set(c, 2, label, DS.kpiLabel).merge(c, 2, c + 3, 2);
    summary.formula(c, 3, src, DS.kpi(color)).merge(c, 3, c + 3, 3);
    summary.formula(c, 4, sub, DS.kpiSub).merge(c, 4, c + 3, 4);
  }
  summary.rowHeights[2] = 22; summary.rowHeights[3] = 32; summary.rowHeights[4] = 16; summary.rowHeights[5] = 6;
  summary.rowHeights[6] = 10;

  // Income, spending and what is left by month (left) and the structure of spending (right), rows 7–21.
  const cats = SR(TC.month, T0, TT - 1);
  const SRT = (c: number) => SR(c, T0, TT - 1);
  panel(1, 7, 9, 21, tr('Доходы и расходы по месяцам'));
  summary.charts.push({ type: 'area', title: '', dark: true, from: [1, 8], to: [10, 21], categories: cats,
    series: [{ name: tr('Доходы'), ref: SRT(TC.inc), color: D.inc }, { name: tr('Расходы'), ref: SRT(TC.exp), color: D.exp }, { name: tr('Остаток'), ref: SRT(TC.bal), color: D.acc }] });
  const rankRange = B(range(COL.rank, exp.first, COL.rank, exp.last));
  const catRange = B(range(COL.cat, exp.first, COL.cat, exp.last));
  const sumRange = B(range(COL.total, exp.first, COL.total, exp.last));
  const TOP = 6;
  for (let k = 0; k < TOP; k++) {
    const v = `LARGE(${rankRange},${k + 1})`;
    summary.formula(H.topName, k + 1, `IF(${v}<=0,"",INDEX(${catRange},MATCH(${v},${rankRange},0)))`);
    summary.formula(H.topSum, k + 1, `IF(${v}<=0,0,N(INDEX(${sumRange},MATCH(${v},${rankRange},0))))`);
  }
  summary.set(H.topName, TOP + 1, tr('Другое'));
  summary.formula(H.topSum, TOP + 1, `MAX(0,${tot(TC.exp)}-SUM(${range(H.topSum, 1, H.topSum, TOP)}))`);
  const palette = [D.acc, D.inc, D.must, D.exp, D.violet, 'F472B6', '64748B'];
  panel(11, 7, 19, 21, tr('Структура расходов'));
  summary.charts.push({ type: 'doughnut', title: '', dark: true, labels: false, holeSize: 62, sliceLine: D.panel, hiddenData: true,
    from: [11, 8], to: [20, 21], categories: SR(H.topName, 1, TOP + 1),
    series: [{ name: tr('Расходы'), ref: SR(H.topSum, 1, TOP + 1) }], pointColors: palette });
  summary.rowHeights[22] = 10;

  // Four gauges under the four cards, rows 23–34.
  panel(1, 23, 19, 34, tr('Показатели'));
  summary.style(5, 24, 5, 34, DS.panel); summary.style(10, 24, 10, 34, DS.panel); summary.style(15, 24, 15, 34, DS.panel);
  const topShare = `IF(N(${tot(TC.exp)})=0,0,MIN(1,${ref(H.topSum, 1, true)}/${tot(TC.exp)}))`;
  const gauges: [number, number, string, string, string][] = [
    [1, H.g1, `IF(N(${tot(TC.inc)})=0,0,MAX(0,MIN(1,${tot(TC.bal)}/${tot(TC.inc)})))`, D.inc, q(tr('Норма сбережений'))],
    [6, H.g2, `IF(N(${tot(TC.exp)})=0,0,MIN(1,${tot(TC.must)}/${tot(TC.exp)}))`, D.must, q(tr('Обязательные в расходах'))],
    [11, H.g3, `IF(N(${tot(TC.inc)})=0,0,MIN(1,${tot(TC.exp)}/${tot(TC.inc)}))`, D.exp, q(tr('Расходы от доходов'))],
    [16, H.g4, topShare, D.violet, `${q(tr('Доля в расходах') + ': ')}&${ref(H.topName, 1, true)}`],
  ];
  for (const [c, hc, f, color, caption] of gauges) {
    summary.formula(hc, 1, f);
    summary.formula(hc, 2, `1-${ref(hc, 1)}`);
    summary.set(hc, 3, 'a'); summary.set(hc, 4, 'b');
    summary.formula(c, 24, ref(hc, 1, true), DS.gauge(color)).merge(c, 24, c + 3, 31);
    summary.formula(c, 32, caption, DS.gaugeCap).merge(c, 32, c + 3, 33);
    summary.charts.push({ type: 'doughnut', title: '', dark: true, labels: false, legend: false, holeSize: 74, sliceLine: D.panel, hiddenData: true,
      from: [c, 24], to: [c + 4, 32], categories: SR(hc, 3, 4), series: [{ name: tr('Показатели'), ref: SR(hc, 1, 2) }], pointColors: [color, D.line] });
  }
  summary.rowHeights[35] = 10;

  // The largest spending, next to the table.
  panel(11, T0 - 2, 19, TR, tr('Крупнейшие расходы'));
  for (let k = 0; k < TOP; k++) {
    const r = T0 + k * 2;
    const name = ref(H.topName, k + 1, true);
    const sum = ref(H.topSum, k + 1, true);
    summary.formula(11, r, name, DS.rankName).merge(11, r, 14, r);
    summary.formula(18, r, `IF(${sum}=0,"",${sum})`, DS.rankSum).merge(18, r, 19, r);
    summary.formula(11, r + 1, `IF(N(${tot(TC.exp)})=0,0,${sum}/${tot(TC.exp)})`, DS.rankBar).merge(11, r + 1, 19, r + 1);
    summary.formula(15, r, `IF(N(${tot(TC.exp)})=0,"",${sum}/${tot(TC.exp)})`, DS.rankPct).merge(15, r, 17, r);
  }
  summary.dataBar(sheetRefLocal(11, T0 + 1, TOP), D.acc, 0);
  for (let r = TR + 1; r <= LAST_ROW; r++) summary.style(0, r, W, r, DS.bg);

  // ── Guide ─────────────────────────────────────────────────────────────────────────────────
  // Row heights are left to the spreadsheet: it fits them to the wrapped text.
  guide.gridLines = false;
  guide.tabColor = 'F59E0B';
  guide.colWidths = { 0: 3, 1: 5, 2: 26, 3: 80 };
  guide.rowHeights[0] = 32;
  guide.set(1, 0, tr('Конструктор бюджета'), S.title);
  guide.set(1, 1, tr('Файл создан приложением {v0}. Заполните его на компьютере и загрузите обратно в приложение.', { v0: inp.generatedAt }), S.subtitle);
  let g = 3;
  const h2 = (t: string) => { guide.set(1, g, t, S.h2); g++; };
  const item = (label: string, textValue: string, marker?: [number, string | number]) => {
    if (marker) guide.set(1, g, marker[1], marker[0]);
    guide.set(2, g, label, S.label);
    guide.set(3, g, textValue, S.text);
    g++;
  };
  h2(tr('Как составить бюджет — 5 шагов'));
  const steps: [string, string][] = [
    [tr('Параметры'), tr('На листе «Параметры» выберите первый месяц и сколько месяцев планируете (до 12). Проверьте категории: в пустые строки внизу таблиц можно вписать новые категории и подкатегории, отметить обязательные платежи и день оплаты.')],
    [tr('Способ расчёта'), tr('На листе «Бюджет» для каждой категории выберите в колонке «Как заполнить» способ: среднее за 3, 6 или 12 месяцев, как год назад или одну сумму каждый месяц. Месяцы заполнятся сами по вашей истории.')],
    [tr('Ваши суммы'), tr('Поправьте план: впишите своё число в любую жёлтую ячейку месяца — оно заменит расчёт. В «Поправку, %» можно вписать, например, 10, чтобы заложить рост цен. Новые строки добавляйте, выбирая категорию из списка.')],
    [tr('Проверка'), tr('На листе «Сводка» видно, сколько вы планируете получить и потратить, сколько уйдёт на обязательные платежи и сколько останется каждый месяц.')],
    [tr('Загрузка'), tr('Сохраните файл в формате .xlsx. В приложении откройте Настройки → Экспорт и импорт → Импорт и нажмите «Загрузить файл» в карточке конструктора. Приложение покажет, что изменится, и применит план после подтверждения.')],
  ];
  steps.forEach(([t, d], i) => item(t, d, [S.step, i + 1]));
  g++;
  h2(tr('Цвета ячеек'));
  const legend: [number, string, string][] = [
    [S.input, tr('Жёлтая'), tr('Сюда вписываете вы: даты, категории, способы расчёта и суммы.')],
    [S.calc, tr('Серая'), tr('Считается автоматически — менять не нужно.')],
    [S.totalMoney, tr('Итог'), tr('Суммы по разделу; подкатегории, чей родитель тоже в плане, в итог не добавляются второй раз.')],
    [S.resultMoney, tr('Остаток'), tr('Доходы минус расходы. Если месяц уходит в минус, ячейка краснеет.')],
  ];
  for (const [st0, t, d] of legend) item(t, d, [st0, '']);
  g++;
  h2(tr('Способы расчёта'));
  const methodHelp: [PlanMethod, string][] = [
    ['avg3', tr('Среднее в месяц за последние 3 полных месяца. Подходит, если расходы недавно изменились.')],
    ['avg6', tr('Среднее за полгода — сглаживает случайные всплески. Хороший выбор по умолчанию.')],
    ['avg12', tr('Среднее за год — для сезонных и редких трат (одежда, подарки, ремонт).')],
    ['lastYear', tr('Ровно столько, сколько было в том же месяце год назад. Учитывает сезонность: отпуск летом, подарки в декабре.')],
    ['fixed', tr('Одна сумма во все месяцы — впишите её в колонку «Сумма в месяц». Удобно для аренды, кредита, подписок.')],
    ['manual', tr('Ничего не считается: впишите суммы по месяцам сами.')],
  ];
  for (const [m, d] of methodHelp) item(methodLabel(m), d);
  g++;
  h2(tr('Полезно знать'));
  const bullet = (t: string) => t.replace(/^•\s*/, '');
  ([
    [tr('Подкатегории'), tr('• Бюджет категории включает её подкатегории. Если вы планируете и категорию, и её подкатегорию, сумма подкатегории — это лимит внутри родителя.')],
    [tr('Пустая ячейка'), tr('• Пустая ячейка или 0 — на этот месяц бюджета по категории нет.')],
    [tr('Валюта плана'), tr('Бюджет можно составить в любой валюте: выберите её на листе «Параметры». История пересчитается по курсу на день создания файла, а при загрузке суммы переведутся в основную валюту приложения.')],
    [tr('Бюджет в приложении'), tr('• В приложении бюджет, созданный вручную, один на все месяцы. Загруженный план задаёт сумму на каждый месяц; если потом изменить бюджет в приложении, сумма снова станет одинаковой.')],
    [tr('Обязательные'), tr('• Обязательные платежи (аренда, кредит, связь) попадают в план обязательных платежей приложения с днём оплаты.')],
    [tr('Лист «Факт»'), tr('• Лист «Факт» — ваши доходы и расходы за 24 месяца из приложения. Он только для справки, загружать его не нужно.')],
    [tr('Подсказки'), tr('• Ячейки с красным уголком содержат подсказку: наведите на них курсор (на телефоне — нажмите на ячейку).')],
    [tr('Листы'), tr('• Не переименовывайте листы и не удаляйте скрытый служебный лист — по ним приложение читает файл.')],
  ] as [string, string][]).forEach(([l, t]) => item(l, bullet(t)));

  wb.activeSheet = 0;
  return wb.toBytes();
}

// ── Reading a filled-in file ────────────────────────────────────────────────────────────────

export interface ParsedLine {
  name: string;
  parent: string;
  sub: string;
  /** Id in the app when the file was made (may be gone since). */
  id?: string;
  values: number[];        // one per month of the plan; empty cells are 0
  mandatory?: boolean;
  dueDay?: number;
}
export interface ParsedPlan {
  months: string[];        // 'YYYY-MM'
  income: ParsedLine[];
  expense: ParsedLine[];
  /** The currency the plan was made in, when not the app's main one (amounts are already converted). */
  currency?: string;
  problems: string[];
}

const text = (v: unknown) => String(v ?? '').trim();
function num(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = text(v).replace(/[\s ]/g, '').replace(',', '.').replace(/[^\d.-]/g, '');
  const n = Number(s);
  return s && Number.isFinite(n) ? n : 0;
}
/** A month from a date cell: an Excel serial, or text such as 01.2027, 2027-01, 01.01.2027. */
function monthFrom(v: unknown): { y: number; m: number } | null {
  if (typeof v === 'number' && v > 0) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 };
  }
  const s = text(v);
  let m = s.match(/^(\d{4})-(\d{1,2})/);
  if (m) return { y: +m[1], m: +m[2] };
  m = s.match(/^(?:\d{1,2}[./])?(\d{1,2})[./](\d{4})$/);
  if (m) return { y: +m[2], m: +m[1] };
  return null;
}

/** Whether the file is a budget builder file (rather than the older simple template). */
export function isBudgetPlan(bytes: Uint8Array): boolean {
  try { return listSheets(bytes).includes(SERVICE_SHEET); } catch { return false; }
}

export function parseBudgetPlan(bytes: Uint8Array): ParsedPlan {
  const sheets = listSheets(bytes);
  const svc = readSheet(bytes, SERVICE_SHEET);
  if (text(svc[0]?.[0]) !== MARK) throw new Error(tr('Это не файл конструктора бюджета. Скачайте его заново в приложении.'));
  // Sheets are found by the names the file was made with (any interface language), else by position.
  const named = (row: number, pos: number) => {
    const n = text(svc[row]?.[14]);
    return readSheet(bytes, n && sheets.includes(n) ? n : sheets[pos]);
  };
  const params = named(1, 1);
  const budget = named(2, 2);
  const problems: string[] = [];

  const col = (c: number) => svc.slice(1).map(r => text(r?.[c]));
  const ids = { expense: new Map<string, string>(), income: new Map<string, string>() };
  col(3).forEach((n, i) => n && ids.expense.set(n.toLowerCase(), col(4)[i]));
  col(5).forEach((n, i) => n && ids.income.set(n.toLowerCase(), col(6)[i]));
  const yes = text(svc[1]?.[9]).toLowerCase();
  // Layout: stored in the file since version 2; files from 1.7.0 use the old one.
  const L = { ...LAYOUT_V1 };
  svc.slice(1, 8).forEach(r => {
    const k = text(r?.[16]) as keyof typeof L;
    if (k in L && typeof r?.[17] === 'number') L[k] = r[17] as number;
  });

  // The plan's currency: amounts are converted into the main one by the rate stored in the file.
  let factor = 1;
  let currency: string | undefined;
  if (L.cur >= 0) {
    const chosen = text(params[L.cur]?.[2]);
    const labels = col(18);
    const i = labels.findIndex(l => l && (l === chosen || l.slice(0, 3) === chosen.slice(0, 3).toUpperCase()));
    const f = i >= 0 ? Number(svc[i + 1]?.[19]) : NaN;
    if (i > 0 && f > 0) { factor = f; currency = labels[i].slice(0, 3); }
    else if (i < 0 && chosen) problems.push(tr('Валюта «{v0}» не найдена в списке — суммы взяты в основной валюте.', { v0: chosen }));
  }

  const start = monthFrom(params[L.start]?.[2]);
  if (!start) throw new Error(tr('На листе «Параметры» не указан первый месяц бюджета.'));
  const count = Math.min(12, Math.max(1, Math.round(num(params[L.count]?.[2]) || 12)));
  const months = Array.from({ length: count }, (_, i) => {
    const d = new Date(start.y, start.m - 1 + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  // Categories from the parameters sheet.
  const cats = { expense: new Map<string, { parent: string; sub: string; mandatory?: boolean; dueDay?: number }>(), income: new Map<string, { parent: string; sub: string }>() };
  for (let r = L.cat0; r < params.length; r++) {
    const row: Row = params[r] ?? [];
    const e = fullName(text(row[0]), text(row[1]));
    if (e) {
      const day = Math.round(num(row[4]));
      const mandatory = text(row[3]).toLowerCase() === yes || /^(да|yes|1|true)$/i.test(text(row[3]));
      cats.expense.set(e.toLowerCase(), { parent: text(row[0]), sub: text(row[1]), mandatory, dueDay: day >= 1 && day <= 31 ? day : undefined });
    }
    const i = fullName(text(row[7]), text(row[8]));
    if (i) cats.income.set(i.toLowerCase(), { parent: text(row[7]), sub: text(row[8]) });
  }

  // Budget lines: the sections are found by their title and total rows (rows may have been added).
  const [incBand, expBand, incTotal, expTotal] = svc.slice(1, 5).map(r => text(r?.[12]));
  const out: { income: ParsedLine[]; expense: ParsedLine[] } = { income: [], expense: [] };
  let kind: 'income' | 'expense' | null = null;
  for (let r = L.bh + 1; r < budget.length; r++) {
    const row: Row = budget[r] ?? [];
    const name = text(row[COL.cat]);
    if (name === incBand) { kind = 'income'; continue; }
    if (name === expBand) { kind = 'expense'; continue; }
    if (name === incTotal || name === expTotal) { kind = null; continue; }
    if (!kind || !name) continue;
    const info = (kind === 'income' ? cats.income : cats.expense).get(name.toLowerCase());
    const [parent, sub] = info ? [info.parent, info.sub] : name.split(' › ').map(s => s.trim()).concat('').slice(0, 2);
    const values = Array.from({ length: count }, (_, i) => Math.round(Math.max(0, num(row[COL.m0 + i])) * factor * 100) / 100);
    const list = out[kind];
    if (list.some(l => l.name.toLowerCase() === name.toLowerCase())) {
      problems.push(tr('«{v0}» указана в бюджете дважды — взята первая строка.', { v0: name }));
      continue;
    }
    const e = kind === 'expense' ? cats.expense.get(name.toLowerCase()) : undefined;
    list.push({ name, parent, sub, id: ids[kind].get(name.toLowerCase()), values, mandatory: e?.mandatory, dueDay: e?.dueDay });
  }
  if (!out.income.length && !out.expense.length) problems.push(tr('В файле не нашлось строк бюджета.'));
  return { months, ...out, currency, problems };
}

