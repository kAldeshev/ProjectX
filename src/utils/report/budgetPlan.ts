// The Excel budget builder: a workbook the app makes from the user's categories and history, which
// the user fills in (on a computer or a phone) and loads back. Sheets: a guide, the parameters
// (period and categories), the budget by months, a summary with charts, the facts for 24 months
// and a hidden service sheet that tells the app how to read the file back.
import { Workbook, range, ref, sheetRef } from '../xlsx/writer';
import { readSheet, listSheets, Row } from '../xlsx/reader';
import { tr } from '../../i18n';

export const SERVICE_SHEET = '_service';
const MARK = 'MC_BUDGET_PLAN';
const VERSION = 1;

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
const COL = { cat: 0, must: 1, sum12: 2, avg3: 3, avg6: 4, avg12: 5, method: 6, pct: 7, amount: 8, m0: 9, total: 21, perMonth: 22, vsAvg: 23, inTotal: 24, parent: 25 };
const HDR = 3;          // header row of the budget, summary and facts sheets
const CAT0 = 11;        // first category row on the parameters sheet
const P_START = 3, P_COUNT = 4, P_END = 5, P_ROUND = 6, P_CUR = 7;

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
  const methodList = SV(range(8, 1, 8, METHODS.length));
  const manualRef = SV(ref(8, 1, true));
  const yesRef = SV(ref(9, 1, true));
  const idCount = Math.max(inp.expense.ids.length, inp.income.ids.length, 1);

  // ── Parameters ────────────────────────────────────────────────────────────────────────────
  params.gridLines = false;
  params.tabColor = '0EA5E9';
  params.rowHeights[0] = 30;
  params.set(0, 0, tr('Параметры бюджета'), S.title);
  params.set(0, 1, tr('Жёлтые ячейки заполняете вы, серые считаются сами. Наведите курсор на ячейку с красным уголком — там подсказка.'), S.subtitle);
  const paramRow = (row: number, label: string, hint: string) => {
    params.set(0, row, label, S.label).merge(0, row, 1, row);
    params.set(3, row, hint, S.hint);
    params.rowHeights[row] = 20;
  };
  paramRow(P_START, tr('Первый месяц бюджета'), tr('Можно указать любой день месяца — берётся весь месяц.'));
  params.set(2, P_START, dateOf(inp.start), S.inputDate);
  params.note(2, P_START, tr('С какого месяца начинается бюджет. Впишите дату, например 01.01.2027.'), tr('Первый месяц'));
  paramRow(P_COUNT, tr('Сколько месяцев планируем'), tr('От 1 до 12: бюджет составляется максимум на год.'));
  params.set(2, P_COUNT, inp.count, S.inputCenter);
  params.note(2, P_COUNT, tr('Число от 1 до 12. На листе «Бюджет» появится столько же колонок с месяцами.'), tr('Длительность'));
  paramRow(P_END, tr('Последний месяц'), tr('Считается автоматически.'));
  params.formula(2, P_END, `DATE(YEAR(${ref(2, P_START)}),MONTH(${ref(2, P_START)})+${ref(2, P_COUNT)}-1,1)`, S.calcDate);
  paramRow(P_ROUND, tr('Округлять расчёт до'), tr('Расчётные суммы округляются до 1, 10, 100 или 1000.'));
  params.set(2, P_ROUND, inp.rounding, S.inputCenter);
  params.note(2, P_ROUND, tr('Суммы, которые файл считает сам (средние, «как год назад»), округляются до этого шага. Вписанные вручную не меняются.'), tr('Округление'));
  paramRow(P_CUR, tr('Валюта'), tr('Основная валюта приложения: все суммы в файле — в ней.'));
  params.set(2, P_CUR, inp.currency, S.calcCenter);
  params.colWidths = { 0: 26, 1: 22, 2: 30, 3: 18, 4: 12, 5: 24, 6: 3, 7: 24, 8: 22, 9: 30, 10: 24 };
  params.validations.push(
    { sqref: ref(2, P_START), type: 'date', operator: 'between', f1: '36526', f2: '73051', promptTitle: tr('Первый месяц'), prompt: tr('Дата начала бюджета, например 01.01.2027'), errorTitle: tr('Нужна дата'), error: tr('Впишите дату, например 01.01.2027') },
    { sqref: ref(2, P_COUNT), type: 'whole', operator: 'between', f1: '1', f2: '12', promptTitle: tr('Месяцев'), prompt: tr('От 1 до 12'), errorTitle: tr('От 1 до 12'), error: tr('Бюджет составляется на 1–12 месяцев') },
    { sqref: ref(2, P_ROUND), list: '"1,10,100,1000"', promptTitle: tr('Округление'), prompt: tr('Выберите шаг округления') },
  );

  // Category tables: expenses on the left, income on the right.
  params.set(0, CAT0 - 2, tr('Категории расходов'), S.bandExp);
  params.style(1, CAT0 - 2, 5, CAT0 - 2, S.bandExp);
  params.set(7, CAT0 - 2, tr('Категории доходов'), S.bandInc);
  params.style(8, CAT0 - 2, 10, CAT0 - 2, S.bandInc);
  const expHead = [tr('Категория'), tr('Подкатегория'), tr('Название в бюджете'), tr('Обязательный платёж'), tr('День оплаты'), tr('Статус')];
  expHead.forEach((h, i) => params.set(i, CAT0 - 1, h, i >= 3 ? S.head : S.headLeft));
  [tr('Категория'), tr('Подкатегория'), tr('Название в бюджете'), tr('Статус')].forEach((h, i) => params.set(7 + i, CAT0 - 1, h, i === 3 ? S.head : S.headLeft));
  params.rowHeights[CAT0 - 1] = 32;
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
  budget.set(0, 1, tr('Суммы в {v0}. Выберите способ в колонке «Как заполнить» — месяцы посчитаются сами. Любую сумму можно перезаписать вручную.', { v0: inp.currency }), S.subtitle);
  const groups: [number, number, string][] = [
    [COL.sum12, COL.avg12, tr('ИСТОРИЯ ИЗ ПРИЛОЖЕНИЯ')],
    [COL.method, COL.amount, tr('РАСЧЁТ')],
    [COL.m0, COL.m0 + MONTHS_COUNT - 1, tr('ПЛАН ПО МЕСЯЦАМ')],
    [COL.total, COL.vsAvg, tr('ИТОГ')],
  ];
  for (const [c1, c2, t] of groups) { budget.set(c1, 2, t, S.group); budget.style(c1 + 1, 2, c2, 2, S.group); budget.merge(c1, 2, c2, 2); }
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
  for (const [c, t, n] of head) { budget.set(c, HDR, t, c === COL.cat ? S.headLeft : S.head); budget.note(c, HDR, n, t); }
  budget.rowHeights[HDR] = 34;
  const startRef = P(ref(2, P_START, true));
  const countRef = P(ref(2, P_COUNT, true));
  for (let i = 0; i < MONTHS_COUNT; i++) {
    budget.formula(COL.m0 + i, HDR, `IF(${i}<N(${countRef}),DATE(YEAR(${startRef}),MONTH(${startRef})+${i},1),"")`, S.headDate);
  }
  budget.note(COL.m0, HDR, tr('Месяцы плана. Жёлтые ячейки считаются по способу из колонки «Как заполнить»; впишите своё число — оно заменит расчёт. Пусто или 0 — бюджета на месяц нет.'), tr('План по месяцам'));
  budget.freeze = { col: 1, row: HDR + 1 };
  budget.colWidths = { [COL.cat]: 32, [COL.must]: 6, [COL.sum12]: 13, [COL.avg3]: 12, [COL.avg6]: 12, [COL.avg12]: 12, [COL.method]: 24, [COL.pct]: 10, [COL.amount]: 13, [COL.total]: 15, [COL.perMonth]: 14, [COL.vsAvg]: 12 };
  for (let i = 0; i < MONTHS_COUNT; i++) budget.colWidths[COL.m0 + i] = 11.5;
  budget.hiddenCols.add(COL.inTotal).add(COL.parent);
  const hdrRef = (c: number) => `${ref(c, HDR).replace(/(\d+)$/, '$$$1')}`;   // e.g. J$4

  const factRows = { expense: { first: 0, last: 0, total: 0 }, income: { first: 0, last: 0, total: 0 } };
  // Facts layout is fixed before the budget formulas refer to it.
  const F0 = HDR + 1;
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
    const fHdr = F(range(FM0, HDR, FMN, HDR));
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
        budget.formula(c, r, `IF(${A}="","",IFERROR(INDEX(${fStat(fc)},MATCH(${A},${fKey},0)),0))`, S.calcMoney));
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
        const lastYear = `IFERROR(INDEX(${fMonths},MATCH(${A},${fKey},0),MATCH(DATE(YEAR(${M}),MONTH(${M})-12,1),${fHdr},0)),0)`;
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
  const inc = section('income', HDR + 1);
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
  budget.whenFormula(range(COL.m0, HDR + 1, COL.m0 + MONTHS_COUNT - 1, rateRow, false), `${ref(COL.m0, HDR).replace(/(\d+)$/, '$$$1')}=""`, offFill);

  // ── Facts ─────────────────────────────────────────────────────────────────────────────────
  facts.gridLines = false;
  facts.tabColor = '94A3B8';
  facts.rowHeights[0] = 30;
  facts.set(0, 0, tr('Факт за 24 месяца'), S.title);
  facts.set(0, 1, tr('Суммы в {v0} по операциям из приложения. Последний месяц — текущий, он ещё не закончился; средние считаются по полным месяцам.', { v0: inp.currency }), S.subtitle);
  [tr('Категория'), tr('Тип'), tr('Сумма за 12 мес'), tr('Среднее 3 мес'), tr('Среднее 6 мес'), tr('Среднее 12 мес')]
    .forEach((h, i) => facts.set(i, HDR, h, i === 0 ? S.headLeft : S.head));
  inp.factMonths.forEach((m, i) => facts.set(FM0 + i, HDR, dateOf(m), S.headDate));
  facts.rowHeights[HDR] = 32;
  facts.freeze = { col: 1, row: HDR + 1 };
  facts.colWidths = { 0: 32, 1: 9, 2: 14, 3: 12, 4: 12, 5: 12 };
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

  // ── Summary ───────────────────────────────────────────────────────────────────────────────
  summary.gridLines = false;
  summary.tabColor = '8B5CF6';
  summary.rowHeights[0] = 30;
  summary.set(1, 0, tr('Сводка бюджета'), S.title);
  summary.set(1, 1, tr('Считается сама по листу «Бюджет». Суммы в {v0}.', { v0: inp.currency }), S.subtitle);
  const T0 = 7;                       // first month row of the table
  const TT = T0 + MONTHS_COUNT;       // totals row
  const kpis: [number, string, string, number][] = [
    [1, tr('Доходы за период'), ref(2, TT), S.kpiInc],
    [3, tr('Расходы за период'), ref(3, TT), S.kpiExp],
    [5, tr('Остаток'), ref(5, TT), S.kpiAcc],
    [7, tr('Обязательные платежи'), ref(4, TT), S.kpiValue],
  ];
  for (const [c, label, src, style] of kpis) {
    summary.set(c, 3, label, S.kpiLabel).style(c + 1, 3, c + 1, 3, S.kpiLabel).merge(c, 3, c + 1, 3);
    summary.formula(c, 4, src, style).style(c + 1, 4, c + 1, 4, style).merge(c, 4, c + 1, 4);
  }
  summary.rowHeights[3] = 20;
  summary.rowHeights[4] = 30;
  const sHead = [tr('Месяц'), tr('Доходы'), tr('Расходы'), tr('в т. ч. обязательные'), tr('Остаток'), tr('Норма сбережений'), tr('Расходы год назад'), tr('К прошлому году')];
  sHead.forEach((h, i) => summary.set(1 + i, T0 - 1, h, i === 0 ? S.headLeft : S.head));
  summary.rowHeights[T0 - 1] = 32;
  summary.note(7, T0 - 1, tr('Расходы в том же месяце год назад — по данным приложения.'), tr('Год назад'));
  summary.note(8, T0 - 1, tr('На сколько план расходов больше (+) или меньше (−), чем год назад.'), tr('К прошлому году'));
  const shortMonths = [tr('янв'), tr('фев'), tr('мар'), tr('апр'), tr('май'), tr('июн'), tr('июл'), tr('авг'), tr('сен'), tr('окт'), tr('ноя'), tr('дек')];
  const fExpTotal = F(range(FM0, factRows.expense.total, FMN, factRows.expense.total));
  const fHdrAll = F(range(FM0, HDR, FMN, HDR));
  const bRow = (row: number) => B(range(COL.m0, row, COL.m0 + MONTHS_COUNT - 1, row));
  for (let i = 0; i < MONTHS_COUNT; i++) {
    const r = T0 + i;
    const R = r + 1;
    summary.formula(0, r, `INDEX(${bRow(HDR)},${i + 1})`);
    summary.formula(1, r, `IF($A${R}="","",CHOOSE(MONTH($A${R}),${shortMonths.map(q).join(',')})&" "&YEAR($A${R}))`, S.label);
    summary.formula(2, r, `IF($A${R}="","",N(INDEX(${bRow(inc.total)},${i + 1})))`, S.sumMoney);
    summary.formula(3, r, `IF($A${R}="","",N(INDEX(${bRow(exp.total)},${i + 1})))`, S.sumMoney);
    summary.formula(4, r, `IF($A${R}="","",N(INDEX(${bRow(mustRow)},${i + 1})))`, S.calcMoney);
    summary.formula(5, r, `IF($A${R}="","",C${R}-D${R})`, S.sumMoney);
    summary.formula(6, r, `IF(OR($A${R}="",N(C${R})=0),"",F${R}/C${R})`, S.calcShare);
    summary.formula(7, r, `IF($A${R}="","",IFERROR(INDEX(${fExpTotal},MATCH(DATE(YEAR($A${R}),MONTH($A${R})-12,1),${fHdrAll},0)),""))`, S.calcMoney);
    summary.formula(8, r, `IF(OR($A${R}="",N(H${R})=0),"",D${R}/H${R}-1)`, S.calcPct);
  }
  const TR = TT + 1;
  summary.set(1, TT, tr('Итого'), S.totalLabel);
  for (const c of [2, 3, 4, 5, 7]) summary.formula(c, TT, `SUM(${range(c, T0, c, TT - 1, false)})`, S.totalMoney);
  summary.formula(6, TT, `IF(N(C${TR})=0,"",F${TR}/C${TR})`, S.totalPct);
  summary.formula(8, TT, `IF(N(H${TR})=0,"",D${TR}/H${TR}-1)`, S.totalSigned);
  summary.whenFormula(range(5, T0, 5, TT, false), `AND(ISNUMBER(F${T0 + 1}),F${T0 + 1}<0)`, negFill);
  summary.whenFormula(range(8, T0, 8, TT, false), `AND(ISNUMBER(I${T0 + 1}),I${T0 + 1}>0.1)`, red);
  summary.dataBar(range(4, T0, 4, TT - 1, false), 'F59E0B', 0);
  summary.hiddenCols.add(0);
  summary.colWidths = { 0: 4, 1: 14, 2: 15, 3: 15, 4: 15, 5: 15, 6: 13, 7: 15, 8: 14 };
  summary.freeze = { col: 0, row: 2 };
  const cats = sheetRef(N.summary, range(1, T0, 1, TT - 1));
  const col = (c: number) => sheetRef(N.summary, range(c, T0, c, TT - 1));
  summary.charts.push(
    { type: 'col', title: tr('Доходы и расходы по месяцам'), from: [1, TT + 2], to: [6, TT + 20], categories: cats,
      series: [{ name: tr('Доходы'), ref: col(2), color: '22C55E' }, { name: tr('Расходы'), ref: col(3), color: 'EF4444' }] },
    { type: 'line', title: tr('Остаток по месяцам'), from: [6, TT + 2], to: [11, TT + 20], categories: cats,
      series: [{ name: tr('Остаток'), ref: col(5), color: '0F766E' }, { name: tr('Обязательные платежи'), ref: col(4), color: 'F59E0B' }] },
  );

  // ── Guide ─────────────────────────────────────────────────────────────────────────────────
  guide.gridLines = false;
  guide.tabColor = 'F59E0B';
  guide.colWidths = { 0: 3, 1: 5, 2: 26, 3: 80 };
  guide.rowHeights[0] = 12;
  guide.set(1, 1, tr('Конструктор бюджета'), S.title);
  guide.rowHeights[1] = 32;
  guide.set(1, 2, tr('Файл создан приложением {v0}. Заполните его на компьютере или телефоне и загрузите обратно в приложение.', { v0: inp.generatedAt }), S.subtitle);
  let g = 4;
  const h2 = (t: string) => { guide.set(1, g, t, S.h2); guide.rowHeights[g] = 22; g++; };
  const para = (c: number, t: string, s = S.text, h = 0) => {
    guide.set(c, g, t, s).merge(c, g, 3, g);
    guide.rowHeights[g] = h || Math.max(18, Math.ceil(t.length / 125) * 15 + 4);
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
  steps.forEach(([t, d], i) => {
    guide.set(1, g, i + 1, S.step);
    guide.set(2, g, t, S.label);
    guide.set(3, g, d, S.text);
    guide.rowHeights[g] = Math.max(32, Math.ceil(d.length / 85) * 15 + 4);
    g++;
  });
  g++;
  h2(tr('Цвета ячеек'));
  const legend: [number, string, string][] = [
    [S.input, tr('Жёлтая'), tr('Сюда вписываете вы: даты, категории, способы расчёта и суммы.')],
    [S.calc, tr('Серая'), tr('Считается автоматически — менять не нужно.')],
    [S.totalMoney, tr('Итог'), tr('Суммы по разделу; подкатегории, чей родитель тоже в плане, в итог не добавляются второй раз.')],
    [S.resultMoney, tr('Остаток'), tr('Доходы минус расходы. Если месяц уходит в минус, ячейка краснеет.')],
  ];
  for (const [s, t, d] of legend) {
    guide.set(1, g, '', s);
    guide.set(2, g, t, S.label);
    guide.set(3, g, d, S.text);
    guide.rowHeights[g] = Math.max(20, Math.ceil(d.length / 85) * 15 + 4);
    g++;
  }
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
  for (const [m, d] of methodHelp) {
    guide.set(2, g, methodLabel(m), S.label);
    guide.set(3, g, d, S.text);
    guide.rowHeights[g] = Math.max(18, Math.ceil(d.length / 85) * 15 + 3);
    g++;
  }
  g++;
  h2(tr('Полезно знать'));
  [
    tr('• Бюджет категории включает её подкатегории. Если вы планируете и категорию, и её подкатегорию, сумма подкатегории — это лимит внутри родителя.'),
    tr('• Пустая ячейка или 0 — на этот месяц бюджета по категории нет.'),
    tr('• В приложении бюджет, созданный вручную, один на все месяцы. Загруженный план задаёт сумму на каждый месяц; если потом изменить бюджет в приложении, сумма снова станет одинаковой.'),
    tr('• Обязательные платежи (аренда, кредит, связь) попадают в план обязательных платежей приложения с днём оплаты.'),
    tr('• Лист «Факт» — ваши доходы и расходы за 24 месяца из приложения. Он только для справки, загружать его не нужно.'),
    tr('• Ячейки с красным уголком содержат подсказку: наведите на них курсор (на телефоне — нажмите на ячейку).'),
    tr('• Не переименовывайте листы и не удаляйте скрытый служебный лист — по ним приложение читает файл.'),
  ].forEach(t => para(2, t));
  guide.freeze = undefined;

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
  /** Categories listed on the parameters sheet (with mandatory flags), for new ones. */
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

  const start = monthFrom(params[P_START]?.[2]);
  if (!start) throw new Error(tr('На листе «Параметры» не указан первый месяц бюджета.'));
  const count = Math.min(12, Math.max(1, Math.round(num(params[P_COUNT]?.[2]) || 12)));
  const months = Array.from({ length: count }, (_, i) => {
    const d = new Date(start.y, start.m - 1 + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  // Categories from the parameters sheet.
  const cats = { expense: new Map<string, { parent: string; sub: string; mandatory?: boolean; dueDay?: number }>(), income: new Map<string, { parent: string; sub: string }>() };
  for (let r = CAT0; r < params.length; r++) {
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
  for (let r = HDR + 1; r < budget.length; r++) {
    const row: Row = budget[r] ?? [];
    const name = text(row[COL.cat]);
    if (name === incBand) { kind = 'income'; continue; }
    if (name === expBand) { kind = 'expense'; continue; }
    if (name === incTotal || name === expTotal) { kind = null; continue; }
    if (!kind || !name) continue;
    const info = (kind === 'income' ? cats.income : cats.expense).get(name.toLowerCase());
    const [parent, sub] = info ? [info.parent, info.sub] : name.split(' › ').map(s => s.trim()).concat('').slice(0, 2);
    const values = Array.from({ length: count }, (_, i) => Math.max(0, num(row[COL.m0 + i])));
    const list = out[kind];
    if (list.some(l => l.name.toLowerCase() === name.toLowerCase())) {
      problems.push(tr('«{v0}» указана в бюджете дважды — взята первая строка.', { v0: name }));
      continue;
    }
    const e = kind === 'expense' ? cats.expense.get(name.toLowerCase()) : undefined;
    list.push({ name, parent, sub, id: ids[kind].get(name.toLowerCase()), values, mandatory: e?.mandatory, dueDay: e?.dueDay });
  }
  if (!out.income.length && !out.expense.length) problems.push(tr('В файле не нашлось строк бюджета.'));
  return { months, ...out, problems };
}

