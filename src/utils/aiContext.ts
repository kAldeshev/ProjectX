// What the model is told about the user's money when they ask a question about it.
// Monthly totals by category cover the whole last year; single operations are given for the
// last 90 days only, so the request stays small and cheap even with years of history.
import { format, startOfMonth, subMonths, subDays } from 'date-fns';
import { localDayKey } from './dateUtils';
import { getLang } from '../i18n';
import { Account, AppSettings, Budget, Transaction } from '../types';
import { getCategoryById, isIncomeCategory } from '../data/categories';
import { signedAmount } from './amounts';
import { monthOverview, budgetMode, activeBudgets, mandatoryCategories } from './planning';
import { debtsByPerson } from './debts';
import { txAccountName } from './accountNames';

const MAX_RECENT = 400;
const n = (x: number) => String(Math.round(x));

function categoryLabel(id: string) {
  const c = getCategoryById(id);
  if (!c) return id;
  const parent = c.parentId ? getCategoryById(c.parentId) : undefined;
  return parent ? `${parent.name} › ${c.name}` : c.name;
}

export function buildFinanceContext(
  transactions: Transaction[],
  accounts: Account[],
  budgets: Budget[],
  settings: AppSettings,
  today = new Date(),
): string {
  const lines: string[] = [];
  lines.push(`Сегодня: ${format(today, 'yyyy-MM-dd')}. Валюта: ${settings.currency} (${settings.currencySymbol}).`);

  lines.push('\n## Счета (название; тип; актив/пассив; баланс)');
  for (const a of accounts) {
    lines.push(`${a.name}; ${a.type}; ${a.assetType === 'asset' ? 'актив' : 'пассив'}; ${n(a.balance)}${a.includeInTotal ? '' : '; не входит в итог'}`);
  }

  // Month × category, last 12 months including the current one.
  const from = startOfMonth(subMonths(today, 11));
  const monthly = new Map<string, Map<string, number>>();
  const monthTotals = new Map<string, { income: number; expense: number }>();
  for (const t of transactions) {
    if (t.type === 'transfer' || t.type === 'adjustment') continue;
    const d = new Date(t.date);
    if (d < from || d > today) continue;
    const m = format(d, 'yyyy-MM');
    const key = `${t.type === 'income' ? 'доход' : 'расход'}: ${categoryLabel(t.categoryId)}`;
    const byCat = monthly.get(m) ?? new Map<string, number>();
    byCat.set(key, (byCat.get(key) ?? 0) + signedAmount(t));
    monthly.set(m, byCat);
    const tot = monthTotals.get(m) ?? { income: 0, expense: 0 };
    if (t.type === 'income') tot.income += signedAmount(t); else tot.expense += signedAmount(t);
    monthTotals.set(m, tot);
  }
  lines.push('\n## Итоги по месяцам (месяц; доходы; расходы)');
  for (const m of [...monthTotals.keys()].sort()) {
    const tot = monthTotals.get(m)!;
    lines.push(`${m}; ${n(tot.income)}; ${n(tot.expense)}`);
  }
  lines.push('\n## По категориям за месяц (месяц; категория; сумма)');
  for (const m of [...monthly.keys()].sort()) {
    for (const [cat, sum] of [...monthly.get(m)!.entries()].sort((a, b) => b[1] - a[1])) {
      if (Math.abs(sum) >= 1) lines.push(`${m}; ${cat}; ${n(sum)}`);
    }
  }

  const mode = budgetMode(settings);
  lines.push(`\n## Планирование: ${mode === 'limit' ? 'общий лимит на месяц, без бюджетов по категориям' : mode === 'budget' ? 'бюджеты по категориям, лимит месяца — их сумма' : 'общий лимит и бюджеты отдельных категорий внутри него'}`);
  const used = activeBudgets(settings, budgets);
  if (used.length) {
    lines.push('\n## Бюджеты (категория; лимит; период)');
    for (const b of used) {
      lines.push(`${categoryLabel(b.categoryId)}${isIncomeCategory(b.categoryId) ? ' (план дохода)' : ''}; ${n(b.limit)}; ${b.period}`);
    }
  }
  const mand = mandatoryCategories();
  if (mand.length) {
    lines.push('\n## Обязательные ежемесячные платежи (категория; сумма; день оплаты)');
    for (const c of mand) lines.push(`${categoryLabel(c.id)}; ${n(c.mandatoryAmount ?? 0)}; ${c.mandatoryDay ?? 31}`);
  }

  const o = monthOverview(settings, budgets, transactions, accounts, today);
  lines.push('\n## Текущий месяц');
  if (o.limit > 0) lines.push(`Общий лимит ${n(o.limit)}, потрачено ${n(o.spent)}, осталось ${n(o.limitLeft)}.`);
  if (settings.incomeDays?.length) lines.push(`Доход приходит ${settings.incomeDays.join(' и ')}-го числа${settings.incomeAmount ? `, обычно ${n(settings.incomeAmount)}` : ''}.`);
  lines.push(`Наличные и карты: ${n(o.liquid)}. Предстоящие обязательные платежи до ${format(o.until, 'yyyy-MM-dd')}: ${n(o.upcomingTotal)}. Свободно: ${n(o.freeUntilIncome)}.`);
  lines.push(`Прогноз на конец месяца: расходы ≈ ${n(o.forecast.spend)}, на счетах ≈ ${n(o.forecast.balance)}.`);

  const debts = debtsByPerson(transactions, accounts).filter(d => Math.abs(d.balance) >= 1);
  if (debts.length) {
    lines.push('\n## Долги по людям (плюс — должны пользователю, минус — должен пользователь)');
    for (const d of debts) lines.push(`${d.person || 'без имени (и начальный остаток счетов «Долг»)'}; ${n(d.balance)}`);
  }

  const since = subDays(today, 90);
  const recent = transactions
    .filter(t => { const d = new Date(t.date); return d >= since && d <= today; })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_RECENT);
  lines.push(`\n## Операции за последние 90 дней${recent.length === MAX_RECENT ? ` (последние ${MAX_RECENT})` : ''} (дата; тип; сумма; категория; счёт; заметка)`);
  for (const t of recent) {
    const type = t.type === 'transfer' ? 'перевод' : t.type === 'adjustment' ? 'корректировка остатка' : t.isRefund ? 'возврат' : t.type === 'income' ? 'доход' : 'расход';
    const where = t.type === 'transfer' ? `${txAccountName(t, accounts) ?? '?'} → ${txAccountName(t, accounts, true) ?? '?'}` : txAccountName(t, accounts) ?? '?';
    const cat = t.type === 'transfer' ? '' : categoryLabel(t.categoryId);
    const note = [t.person, t.note].filter(Boolean).join(', ').replace(/[;\n]/g, ' ');
    lines.push(`${localDayKey(t.date)}; ${type}; ${n(t.amount)}; ${cat}; ${where}; ${note}`);
  }
  return lines.join('\n');
}

export const FINANCE_SYSTEM = (context: string) => `Ты — помощник в приложении учёта личных финансов MoneyControl. ${{ ru: 'Отвечай на русском', en: 'Answer in English', kk: 'Қазақ тілінде жауап бер', zh: '请用中文回答', es: 'Responde en español', it: 'Rispondi in italiano', de: 'Antworte auf Deutsch', tr: 'Türkçe cevap ver', ja: '日本語で答えてください' }[getLang()]} (на языке вопроса пользователя), коротко и по делу.
Ниже данные пользователя. Опирайся только на них; считай аккуратно и приводи суммы с разделителями тысяч и валютой.
Если данных для ответа не хватает (например, нужен период старше года или старые отдельные операции), прямо скажи об этом.
Не давай инвестиционных рекомендаций по конкретным ценным бумагам. Можно давать общие советы по бюджету и экономии, опираясь на цифры.
Форматирование: обычный текст, короткие абзацы или списки с «•». Без таблиц и без Markdown-заголовков.

${context}`;
