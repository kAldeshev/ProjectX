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
  for (const sh of [guide, params, budget, summary, facts]) sh.zoom = 80;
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

  // ── Summary: a light dashboard ────────────────────────────────────────────────────────────
  // Two columns of white panels on a grey page: left B–J, right L–T (K is the gap).
  // Everything the charts plot sits on the hidden service sheet (columns AE on), not in hidden
  // columns here: Google Sheets does not plot hidden columns, while data on a hidden sheet is fine.
  // Nothing is drawn under a chart, so the page reads the same where charts are opaque.
  summary.gridLines = false;
  summary.tabColor = '8E86C1';
  const D = { page: 'F2F2F2', panel: 'FFFFFF', tile: 'F5F5F5', ink: '262626', text: '404040', muted: '8C8C8C',
    violet: '9C94C8', lilac: 'D2CEE8', grey: 'BDBDBD', light: 'E6E6E6', orange: 'FF9966', green: '8FD47A', red: 'C0392B', yellow: 'F4C26B' };
  const ds = (spec: Parameters<typeof st.add>[0]) => st.add({ fill: D.panel, color: D.text, ...spec });
  const DS = {
    page: st.add({ fill: D.page }),
    panel: st.add({ fill: D.panel }),
    title: st.add({ fill: D.page, color: D.ink, size: 20, v: 'center' }),
    period: st.add({ fill: D.page, color: D.muted, h: 'right', v: 'center', size: 10 }),
    panelTitle: ds({ color: D.ink, size: 14, v: 'center' }),
    sub: ds({ color: '595959', size: 11, v: 'bottom' }),
    ringPct: (color: string) => ds({ color, bold: true, size: 16, numFmt: '0%', h: 'center', v: 'center' }),
    caption: ds({ color: D.muted, size: 9, h: 'center', v: 'top', wrap: true }),
    strip: (color: string) => st.add({ fill: color }),
    tileLabel: ds({ color: D.text, size: 9, v: 'bottom' }),
    tileValue: ds({ color: D.ink, bold: true, size: 12, v: 'top' }),
    boxValue: st.add({ fill: D.tile, color: D.ink, size: 15, numFmt: MONEY, h: 'center', v: 'bottom', border: 'all', borderColor: D.panel }),
    boxLabel: st.add({ fill: D.tile, color: D.muted, size: 9, h: 'center', v: 'top', wrap: true, border: 'all', borderColor: D.panel }),
    catName: ds({ color: D.text, size: 9, h: 'right', v: 'center' }),
    catSum: ds({ color: D.ink, size: 9, numFmt: MONEY, h: 'center', v: 'center' }),
    legend: (color: string) => ds({ color, size: 9, v: 'center' }),
    th: ds({ color: D.muted, bold: true, size: 9, h: 'center', v: 'center', wrap: true, border: 'bottom', borderColor: D.grey }),
    thLeft: ds({ color: D.muted, bold: true, size: 9, h: 'left', v: 'center', border: 'bottom', borderColor: D.grey }),
    td: ds({ border: 'bottom', borderColor: D.light, v: 'center' }),
    tdMoney: ds({ border: 'bottom', borderColor: D.light, numFmt: MONEY, v: 'center' }),
    tdMuted: ds({ border: 'bottom', borderColor: D.light, numFmt: MONEY, color: D.muted, v: 'center' }),
    tdPct: ds({ border: 'bottom', borderColor: D.light, numFmt: '0%', h: 'center', v: 'center' }),
    tdSigned: ds({ border: 'bottom', borderColor: D.light, numFmt: '+0%;-0%;0%', h: 'center', v: 'center' }),
    tt: ds({ bold: true, color: D.ink, border: 'top', borderColor: D.grey, v: 'center' }),
    ttMoney: ds({ bold: true, color: D.ink, border: 'top', borderColor: D.grey, numFmt: MONEY, v: 'center' }),
    ttPct: ds({ bold: true, color: D.ink, border: 'top', borderColor: D.grey, numFmt: '0%', h: 'center', v: 'center' }),
    ttSigned: ds({ bold: true, color: D.ink, border: 'top', borderColor: D.grey, numFmt: '+0%;-0%;0%', h: 'center', v: 'center' }),
  };
  const dGreen = st.dxf({ color: '2E8B57' });
  const dRed = st.dxf({ color: D.red });
  const W = 20;                                            // last column (U), a margin
  summary.colWidths = { 0: 2, 10: 2.5, [W]: 2 };
  for (let c = 1; c < W; c++) if (c !== 10) summary.colWidths[c] = 10.5;
  const LAST_ROW = 53;
  summary.style(0, 0, W, LAST_ROW, DS.page);
  for (let r = 3; r <= LAST_ROW; r++) summary.rowHeights[r] = 20;
  const panel = (c1: number, r1: number, c2: number, r2: number, title?: string) => {
    summary.style(c1, r1, c2, r2, DS.panel);
    if (title) { summary.set(c1, r1, title, DS.panelTitle); summary.rowHeights[r1] = 32; }
  };
  const L = (c: number) => ref(c, 0).replace(/\d+$/, '');   // column letter
  const SR = (c: number, r1: number, r2: number) => sheetRef(N.summary, range(c, r1, c, r2));
  const VR = (c: number, r1: number, r2: number) => SV(range(c, r1, c, r2));
  const sv = (c: number, r: number) => SV(ref(c, r, true));

  // Helpers on the service sheet; month i is on row i + 1.
  const HS = { date: 30, incLY: 31, avg: 32, shareCat: 33, share: 34, ringCat: 37, ring1: 38, ring2: 39,
    topName: 40, topSum: 41, pieName: 42, pieSum: 43, grp: 44, grpLabel: 48, mlabel: 49 };
  ([['date', HS.date], ['income last year', HS.incLY], ['average spending', HS.avg], ['shares', HS.shareCat], ['rings', HS.ringCat],
    ['top names', HS.topName], ['top sums', HS.topSum], ['pie', HS.pieName], ['groups', HS.grp], ['group labels', HS.grpLabel]] as [string, number][])
    .forEach(([t, c]) => svc.set(c, 0, t));

  // Month table (bottom left): the data for the charts above.
  const T0 = 38;                                           // first month row
  const TT = T0 + MONTHS_COUNT;                            // total row
  const TR = TT + 1;
  const TC = { month: 1, inc: 2, exp: 3, must: 4, bal: 5, rate: 6, ly: 7, vsLy: 8 };
  const shortMonths = [tr('янв'), tr('фев'), tr('мар'), tr('апр'), tr('май'), tr('июн'), tr('июл'), tr('авг'), tr('сен'), tr('окт'), tr('ноя'), tr('дек')];
  const monthName = (d: string) => `CHOOSE(MONTH(${d}),${shortMonths.map(q).join(',')})`;
  const fExpTotal = F(range(FM0, factRows.expense.total, FMN, factRows.expense.total));
  const fIncTotal = F(range(FM0, factRows.income.total, FMN, factRows.income.total));
  const fHdrAll = F(range(FM0, HDR, FMN, HDR));
  const bRow = (row: number) => B(range(COL.m0, row, COL.m0 + MONTHS_COUNT - 1, row));
  const ly = (src: string, d: string) => `IFERROR(INDEX(${src},MATCH(DATE(YEAR(${d}),MONTH(${d})-12,1),${fHdrAll},0))/${curK},"")`;
  panel(1, T0 - 2, 9, TR, tr('По месяцам'));
  const sHead: [number, string][] = [[TC.month, tr('Месяц')], [TC.inc, tr('Доходы')], [TC.exp, tr('Расходы')], [TC.must, tr('в т. ч. обязательные')],
    [TC.bal, tr('Остаток')], [TC.rate, tr('Норма сбережений')], [TC.ly, tr('Расходы год назад')], [TC.vsLy, tr('К прошлому году')]];
  for (const [c, h] of sHead) summary.set(c, T0 - 1, h, c === TC.month ? DS.thLeft : DS.th);
  summary.rowHeights[T0 - 1] = 34;
  summary.note(TC.ly, T0 - 1, tr('Расходы в том же месяце год назад — по данным приложения.'), tr('Год назад'));
  summary.note(TC.vsLy, T0 - 1, tr('На сколько план расходов больше (+) или меньше (−), чем год назад.'), tr('К прошлому году'));
  const X = (c: number, R: number) => `${L(c)}${R}`;
  const tableExp = range(TC.exp, T0, TC.exp, TT - 1);
  for (let i = 0; i < MONTHS_COUNT; i++) {
    const r = T0 + i;
    const R = r + 1;
    const d = sv(HS.date, i + 1);
    svc.formula(HS.date, i + 1, `INDEX(${bRow(BH)},${i + 1})`);
    svc.formula(HS.incLY, i + 1, `IF(${ref(HS.date, i + 1)}="","",${ly(fIncTotal, ref(HS.date, i + 1))})`);
    svc.formula(HS.avg, i + 1, `IF(${ref(HS.date, i + 1)}="",NA(),AVERAGE(${sheetRef(N.summary, tableExp)}))`);
    summary.formula(TC.month, r, `IF(${d}="","",${monthName(d)}&" "&YEAR(${d}))`, DS.td);
    summary.formula(TC.inc, r, `IF(${d}="","",N(INDEX(${bRow(inc.total)},${i + 1})))`, DS.tdMoney);
    summary.formula(TC.exp, r, `IF(${d}="","",N(INDEX(${bRow(exp.total)},${i + 1})))`, DS.tdMoney);
    summary.formula(TC.must, r, `IF(${d}="","",N(INDEX(${bRow(mustRow)},${i + 1})))`, DS.tdMuted);
    summary.formula(TC.bal, r, `IF(${d}="","",${X(TC.inc, R)}-${X(TC.exp, R)})`, DS.tdMoney);
    summary.formula(TC.rate, r, `IF(OR(${d}="",N(${X(TC.inc, R)})=0),"",${X(TC.bal, R)}/${X(TC.inc, R)})`, DS.tdPct);
    summary.formula(TC.ly, r, `IF(${d}="","",${ly(fExpTotal, d)})`, DS.tdMuted);
    summary.formula(TC.vsLy, r, `IF(OR(${d}="",N(${X(TC.ly, R)})=0),"",${X(TC.exp, R)}/${X(TC.ly, R)}-1)`, DS.tdSigned);
    summary.style(9, r, 9, r, DS.td);
  }
  summary.set(TC.month, TT, tr('Итого'), DS.tt);
  summary.style(9, TT, 9, TT, DS.tt);
  for (const c of [TC.inc, TC.exp, TC.must, TC.bal, TC.ly]) summary.formula(c, TT, `SUM(${range(c, T0, c, TT - 1, false)})`, DS.ttMoney);
  summary.formula(TC.rate, TT, `IF(N(${X(TC.inc, TR)})=0,"",${X(TC.bal, TR)}/${X(TC.inc, TR)})`, DS.ttPct);
  summary.formula(TC.vsLy, TT, `IF(N(${X(TC.ly, TR)})=0,"",${X(TC.exp, TR)}/${X(TC.ly, TR)}-1)`, DS.ttSigned);
  summary.whenFormula(range(TC.bal, T0, TC.bal, TT, false), `AND(ISNUMBER(${X(TC.bal, T0 + 1)}),${X(TC.bal, T0 + 1)}<0)`, dRed);
  summary.whenFormula(range(TC.vsLy, T0, TC.vsLy, TT, false), `AND(ISNUMBER(${X(TC.vsLy, T0 + 1)}),${X(TC.vsLy, T0 + 1)}>0.05)`, dRed);
  summary.whenFormula(range(TC.vsLy, T0, TC.vsLy, TT, false), `AND(ISNUMBER(${X(TC.vsLy, T0 + 1)}),${X(TC.vsLy, T0 + 1)}<-0.05)`, dGreen);
  const tot = (c: number) => ref(c, TT, true);
  const totS = (c: number) => sheetRef(N.summary, tot(c));      // the same, from the service sheet
  const incLY = `SUM(${VR(HS.incLY, 1, MONTHS_COUNT)})`;
  // Chart labels: the month alone, so twelve of them fit under a small chart.
  for (let i = 0; i < MONTHS_COUNT; i++) svc.formula(HS.mlabel, i + 1, `IF(${ref(HS.date, i + 1)}="","",${monthName(ref(HS.date, i + 1))})`);
  const cats = VR(HS.mlabel, 1, MONTHS_COUNT);
  const SRT = (c: number) => SR(c, T0, TT - 1);

  // Page titles.
  summary.rowHeights[0] = 40;
  summary.rowHeights[1] = 8;
  summary.set(1, 0, tr('Основные показатели'), DS.title);
  summary.set(11, 0, tr('Бюджет подробно'), DS.title);
  summary.formula(16, 0, `${L(TC.month)}${T0 + 1}&" — "&INDEX(${range(TC.month, T0, TC.month, TT - 1)},MAX(1,MIN(12,N(${sheetRef(N.params, ref(2, P_COUNT, true))}))))`, DS.period);
  summary.merge(16, 0, 19, 0);

  // ── Left, top: where the income goes (rows 2–17).
  panel(1, 2, 9, 17, tr('Куда уходит доход'));
  svc.set(HS.shareCat, 1, tr('Доходы'));
  const incTot = `N(${totS(TC.inc)})`;
  svc.formula(HS.share, 1, `IF(${incTot}=0,0,${totS(TC.must)}/${incTot})`);
  svc.formula(HS.share + 1, 1, `IF(${incTot}=0,0,MAX(0,${totS(TC.exp)}-${totS(TC.must)})/${incTot})`);
  svc.formula(HS.share + 2, 1, `IF(${incTot}=0,0,MAX(0,${totS(TC.bal)})/${incTot})`);
  summary.charts.push({ type: 'bar', title: '', transparent: true, percent: true, hideAxes: true, legendPos: 't', gapWidth: 20, labelFmt: '0%',
    from: [1, 3], to: [10, 6], categories: VR(HS.shareCat, 1, 1),
    series: [
      { name: tr('Обязательные платежи'), ref: VR(HS.share, 1, 1), color: D.violet, labels: true },
      { name: tr('Прочие расходы'), ref: VR(HS.share + 1, 1, 1), color: D.lilac, labels: true },
      { name: tr('Остаток'), ref: VR(HS.share + 2, 1, 1), color: D.light, outline: D.grey, labels: true },
    ] });
  // Two rings and the income/spending curve.
  svc.set(HS.ringCat, 1, 'a'); svc.set(HS.ringCat, 2, 'b');
  const rings: [number, number, string, string, string][] = [
    [1, HS.ring1, `IF(${incTot}=0,0,MAX(0,MIN(1,${totS(TC.bal)}/${incTot})))`, D.violet, tr('Норма сбережений')],
    [3, HS.ring2, `IF(${incTot}=0,0,MIN(1,${totS(TC.exp)}/${incTot}))`, D.orange, tr('Расходы от доходов')],
  ];
  for (const [c, hc, f, color, caption] of rings) {
    svc.formula(hc, 1, f);
    svc.formula(hc, 2, `1-${ref(hc, 1)}`);
    summary.charts.push({ type: 'doughnut', title: '', transparent: true, labels: false, legend: false, holeSize: 72, sliceLine: D.panel,
      from: [c, 7], to: [c + 2, 15], categories: VR(HS.ringCat, 1, 2), series: [{ name: caption, ref: VR(hc, 1, 2) }], pointColors: [color, D.light] });
    summary.formula(c, 15, sv(hc, 1), DS.ringPct(color)).merge(c, 15, c + 1, 15);
    summary.set(c, 16, caption, DS.caption).merge(c, 16, c + 1, 16);
  }
  summary.rowHeights[15] = 26; summary.rowHeights[16] = 26;
  summary.set(5, 7, tr('Доходы и расходы'), DS.sub);
  summary.charts.push({ type: 'area', title: '', transparent: true, legendPos: 'b', from: [5, 8], to: [10, 17], categories: cats,
    series: [{ name: tr('Доходы'), ref: SRT(TC.inc), color: D.green }, { name: tr('Расходы'), ref: SRT(TC.exp), color: D.violet }] });
  summary.rowHeights[18] = 12;

  // ── Left, bottom: against last year, and spending by month with its average (rows 19–34).
  panel(1, 19, 9, 34, tr('Сравнение с прошлым годом'));
  const pct = (v: string) => `TEXT(${v},"+0%;-0%;0%")`;
  const ratio = (a: string, b: string) => `IF(N(${b})<=0,"—",${pct(`${a}/${b}-1`)})`;
  const rateNow = `${tot(TC.bal)}/${tot(TC.inc)}`;
  const rateLY = `(${incLY}-${tot(TC.ly)})/${incLY}`;
  const tiles: [number, string, string, string][] = [
    [1, tr('Доходы'), ratio(tot(TC.inc), incLY), D.green],
    [3, tr('Расходы'), ratio(tot(TC.exp), tot(TC.ly)), D.orange],
    [5, tr('Остаток'), ratio(tot(TC.bal), `(${incLY}-${tot(TC.ly)})`), D.violet],
    [7, tr('Норма сбережений'), `IF(OR(N(${tot(TC.inc)})=0,N(${incLY})=0),"—",TEXT((${rateNow}-${rateLY})*100,"+0;-0;0")&" "&${q(tr('п. п.'))})`, D.grey],
  ];
  for (const [c, label, f, color] of tiles) {
    summary.style(c, 20, c + 1, 20, DS.strip(color));
    summary.set(c, 21, label, DS.tileLabel).merge(c, 21, c + 1, 21);
    summary.formula(c, 22, f, DS.tileValue).merge(c, 22, c + 1, 22);
  }
  summary.rowHeights[20] = 6;
  summary.note(1, 21, tr('Весь план по сравнению с теми же месяцами год назад, по данным приложения.'), tr('Сравнение с прошлым годом'));
  summary.set(1, 24, tr('Расходы по месяцам'), DS.sub);
  summary.charts.push({ type: 'col', title: '', transparent: true, legendPos: 'b', gapWidth: 40, from: [1, 25], to: [10, 34], categories: cats,
    series: [{ name: tr('Расходы'), ref: SRT(TC.exp), color: D.lilac, outline: D.violet },
      { name: tr('Среднее'), ref: VR(HS.avg, 1, MONTHS_COUNT), color: D.red, line: true, dash: true }] });

  // ── Right: totals, the remainder, the structure and the categories by period (rows 2–34).
  panel(11, 2, 19, 34, tr('Итоги плана'));
  summary.set(11, 3, tr('Показатели'), DS.sub);
  const boxes: [number, number, string, string][] = [
    [11, 4, tot(TC.inc), tr('Доходы за период')], [13, 4, tot(TC.exp), tr('Расходы за период')],
    [11, 6, tot(TC.bal), tr('Остаток')], [13, 6, tot(TC.must), tr('Обязательные платежи')],
  ];
  for (const [c, r, f, label] of boxes) {
    summary.formula(c, r, f, DS.boxValue).merge(c, r, c + 1, r);
    summary.set(c, r + 1, label, DS.boxLabel).merge(c, r + 1, c + 1, r + 1);
  }
  summary.rowHeights[4] = 28; summary.rowHeights[6] = 28;
  summary.set(15, 3, tr('Остаток по месяцам'), DS.sub);
  summary.charts.push({ type: 'col', title: '', transparent: true, legend: false, gapWidth: 30, from: [15, 4], to: [20, 9], categories: cats,
    series: [{ name: tr('Остаток'), ref: SRT(TC.bal), color: D.light, outline: '7F7F7F' }] });

  // The largest categories: ten for the bars, six and «other» for the ring.
  const rankRange = B(range(COL.rank, exp.first, COL.rank, exp.last));
  const catRange = B(range(COL.cat, exp.first, COL.cat, exp.last));
  const sumRange = B(range(COL.total, exp.first, COL.total, exp.last));
  const monthBlock = B(range(COL.m0, exp.first, COL.m0 + MONTHS_COUNT - 1, exp.last));
  const TOP = 10;
  const GROUPS = 4;
  const count = `N(${sheetRef(N.params, ref(2, P_COUNT, true))})`;
  for (let k = 0; k < TOP; k++) {
    const v = `LARGE(${rankRange},${k + 1})`;
    const at = `MATCH(${v},${rankRange},0)`;
    svc.formula(HS.topName, k + 1, `IFERROR(IF(${v}<=0,"",INDEX(${catRange},${at})),"")`);
    svc.formula(HS.topSum, k + 1, `IFERROR(IF(${v}<=0,0,N(INDEX(${sumRange},${at}))),0)`);
    for (let g = 0; g < GROUPS; g++) {
      svc.formula(HS.grp + g, k + 1,
        `IFERROR(IF(${v}<=0,0,SUM(INDEX(${monthBlock},${at},${g * 3 + 1}):INDEX(${monthBlock},${at},${g * 3 + 3}))),0)`);
    }
  }
  const PIE = 6;
  for (let k = 0; k < PIE; k++) {
    svc.formula(HS.pieName, k + 1, ref(HS.topName, k + 1));
    svc.formula(HS.pieSum, k + 1, ref(HS.topSum, k + 1));
  }
  svc.set(HS.pieName, PIE + 1, tr('Другое'));
  svc.formula(HS.pieSum, PIE + 1, `MAX(0,N(${sheetRef(N.summary, tot(TC.exp))})-SUM(${range(HS.pieSum, 1, HS.pieSum, PIE)}))`);
  summary.set(11, 9, tr('Структура расходов'), DS.sub);
  summary.charts.push({ type: 'doughnut', title: '', transparent: true, labels: true, holeSize: 55, sliceLine: D.panel, legendPos: 'r',
    from: [11, 10], to: [20, 22], categories: VR(HS.pieName, 1, PIE + 1),
    series: [{ name: tr('Расходы'), ref: VR(HS.pieSum, 1, PIE + 1) }],
    pointColors: [D.violet, D.orange, D.green, D.grey, D.lilac, D.yellow, D.light] });

  // Categories by quarter of the plan: names and totals in cells, bars beside them, one row each.
  const C0 = 24;
  const grpColors = [D.violet, D.grey, D.orange, D.green];
  summary.set(11, C0 - 2, tr('Расходы по категориям'), DS.sub);
  for (let g = 0; g < GROUPS; g++) {
    const a = g * 3 + 1;
    const b = `MIN(${g * 3 + 3},${count})`;
    svc.formula(HS.grpLabel, g + 1,
      `IF(${a}>${count},"",${monthName(`INDEX(${VR(HS.date, 1, MONTHS_COUNT)},${a})`)}&"–"&${monthName(`INDEX(${VR(HS.date, 1, MONTHS_COUNT)},${b})`)})`);
    summary.formula(14 + g, C0 - 1, `IF(${sv(HS.grpLabel, g + 1)}="","","■ "&${sv(HS.grpLabel, g + 1)})`, DS.legend(grpColors[g]));
  }
  for (let k = 0; k < TOP; k++) {
    const r = C0 + k;
    summary.formula(11, r, sv(HS.topName, k + 1), DS.catName).merge(11, r, 12, r);
    summary.formula(13, r, `IF(${sv(HS.topSum, k + 1)}=0,"",${sv(HS.topSum, k + 1)})`, DS.catSum);
  }
  summary.whenFormula(range(13, C0, 13, C0 + TOP - 1, false), `${ref(13, C0)}<>""`, st.dxf({ fill: D.tile }));
  summary.charts.push({ type: 'bar', title: '', transparent: true, stacked: true, hideAxes: true, legend: false, fullPlot: true, gapWidth: 45,
    from: [14, C0], to: [20, C0 + TOP], categories: VR(HS.topName, 1, TOP),
    series: Array.from({ length: GROUPS }, (_, g) => ({ name: String(g + 1), ref: VR(HS.grp + g, 1, TOP), color: grpColors[g] })) });
  summary.rowHeights[35] = 12;

  // ── Bottom right: the plan against the same months last year.
  panel(11, T0 - 2, 19, TR, tr('План и прошлый год'));
  summary.charts.push({ type: 'line', title: '', transparent: true, legendPos: 'b', from: [11, T0 - 1], to: [20, TR], categories: cats,
    series: [{ name: tr('Расходы'), ref: SRT(TC.exp), color: D.violet }, { name: tr('Расходы год назад'), ref: SRT(TC.ly), color: D.grey }] });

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

