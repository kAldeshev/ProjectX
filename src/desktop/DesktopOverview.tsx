// The desktop «Обзор» page (web build only): the month at a glance — balance, income and spending,
// the limit and the money free until the next income, mandatory payments, twelve months of income
// and spending, the largest categories and the latest operations.
import React, { useMemo, useState } from 'react';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { format } from 'date-fns';
import type { RootStackParamList } from '../types';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { getCategoryById } from '../data/categories';
import { useColors } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { withSymbol } from '../utils/currency';
import { signedAmount } from '../utils/amounts';
import { parseISO, formatMonthYear } from '../utils/dateUtils';
import { monthOverview, monthAnalytics, upcomingMandatory, budgetMode } from '../utils/planning';
import { tr, dateLocale } from '../i18n';
import { useDesktopStore } from './desktopStore';
import { cssVars, DESKTOP_CSS } from './desktopCss';
import { categoryLabel } from './DesktopTransactions';
import { txAccountName } from '../utils/accountNames';

type Nav = NativeStackNavigationProp<RootStackParamList>;
const topId = (id: string) => getCategoryById(id)?.parentId ?? id;

export function DesktopOverviewView() {
  const colors = useColors();
  const navigation = useNavigation<Nav>();
  const all = useTransactionsStore(s => s.transactions);
  const accounts = useAccountsStore(s => s.accounts);
  const total = useAccountsStore(s => s.getTotalBalance)();
  const settings = useSettingsStore(s => s.settings);
  const budgets = useBudgetsStore(s => s.budgets);
  useCategoriesStore(s => s.customCategories);
  const [hoverBar, setHoverBar] = useState<number | null>(null);

  const today = new Date();
  const y = today.getFullYear(), m = today.getMonth();
  const fmt = (v: number) => formatAmount(v, settings);

  const ov = useMemo(() => monthOverview(settings, budgets, all, accounts, today), [settings, budgets, all, accounts]);
  const an = useMemo(() => monthAnalytics(all, today, today), [all]);

  const month = useMemo(() => {
    let income = 0, expense = 0, prevIncome = 0;
    for (const t of all) {
      const d = parseISO(t.date);
      if (t.type === 'income') {
        if (d.getFullYear() === y && d.getMonth() === m) income += signedAmount(t);
        else if (d.getFullYear() === (m ? y : y - 1) && d.getMonth() === (m + 11) % 12 && d.getDate() <= today.getDate()) prevIncome += signedAmount(t);
      } else if (t.type === 'expense' && d.getFullYear() === y && d.getMonth() === m) expense += signedAmount(t);
    }
    return { income, expense, prevIncome };
  }, [all]);

  // Twelve months of income and spending, this month last.
  const bars = useMemo(() => {
    const list = Array.from({ length: 12 }, (_, i) => ({ date: new Date(y, m - 11 + i, 1), income: 0, expense: 0 }));
    for (const t of all) {
      if (t.type === 'transfer') continue;
      const d = parseISO(t.date);
      const i = (d.getFullYear() - list[0].date.getFullYear()) * 12 + d.getMonth() - list[0].date.getMonth();
      if (i < 0 || i > 11) continue;
      if (t.type === 'income') list[i].income += signedAmount(t); else list[i].expense += signedAmount(t);
    }
    return list;
  }, [all]);

  const topCats = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of all) {
      if (t.type !== 'expense') continue;
      const d = parseISO(t.date);
      if (d.getFullYear() !== y || d.getMonth() !== m) continue;
      const k = topId(t.categoryId);
      map.set(k, (map.get(k) ?? 0) + signedAmount(t));
    }
    return [...map.entries()].filter(([, v]) => v >= 0.5).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [all]);

  const upcoming = useMemo(() => upcomingMandatory(all, today, new Date(y, m + 1, 1)), [all]);
  const recent = useMemo(() => [...all].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8), [all]);

  /** Opens the operations table on a month, optionally on one category's spending. */
  const openOps = (date: Date, categoryId?: string) => {
    const st = useDesktopStore.getState();
    st.setPeriodKind('month'); st.setAnchor(date); st.setAccountId(null);
    st.setTypeFilter(categoryId ? 'expense' : 'all'); st.setCatFilter(categoryId ?? '');
    navigation.navigate('Main', { screen: 'Transactions' } as any);
  };
  const goBudgets = () => navigation.navigate('Main', { screen: 'Budgets' } as any);

  const change = (p: number | null, goodWhenUp: boolean) => {
    if (p === null || !Number.isFinite(p)) return null;
    const v = Math.round(p);
    const good = goodWhenUp ? v >= 0 : v <= 0;
    return <span style={{ color: v === 0 ? colors.textTertiary : good ? colors.success : colors.expense, fontWeight: 600 }}>{v > 0 ? '+' : ''}{v}%</span>;
  };
  const incomeVsPrev = month.prevIncome >= 0.5 ? ((month.income - month.prevIncome) / month.prevIncome) * 100 : null;

  const limitOn = ov.limit > 0;
  const used = limitOn ? Math.min(1, ov.spent / ov.limit) : 0;
  const over = limitOn && ov.spent > ov.limit;
  const untilText = ov.nextIncome ? format(ov.nextIncome, 'd MMMM', { locale: dateLocale() }) : tr('конца месяца');

  const maxBar = Math.max(1, ...bars.flatMap(b => [b.income, b.expense]));
  const W = 640, H = 200, padB = 22, colW = W / 12, bw = Math.min(16, colW / 3);

  return (
    <div className="mmd" style={cssVars(colors) as React.CSSProperties}>
      <style>{DESKTOP_CSS + OVERVIEW_CSS}</style>
      <div className="mmd-top">
        <div style={{ fontSize: 20, fontWeight: 700 }}>{tr('Обзор')}</div>
        <div style={{ color: colors.textSecondary, textTransform: 'capitalize' }}>{formatMonthYear(today)}</div>
        <button className="mmd-primary" style={{ marginLeft: 'auto' }} onClick={() => navigation.navigate('AddTransaction')} title="Ctrl+N">
          <MaterialIcons name="add" size={18} color="#FFFFFF" />{tr('Операция')}
        </button>
      </div>

      <div className="mmo-scroll">
        <div className="mmo-kpis">
          <div className="mmo-card">
            <div className="mmo-label">{tr('Баланс')}</div>
            <div className="mmo-big" style={{ color: total >= 0 ? colors.text : colors.liability }}>{fmt(total)}</div>
            <div className="mmo-sub">{tr('Счетов: {v0}', { v0: accounts.length })}</div>
          </div>
          <div className="mmo-card mmo-click" onClick={() => openOps(today)}>
            <div className="mmo-label">{tr('Доходы за месяц')}</div>
            <div className="mmo-big" style={{ color: colors.income }}>{fmt(month.income)}</div>
            <div className="mmo-sub">{change(incomeVsPrev, true) ?? '—'} {incomeVsPrev !== null && tr('к тем же дням прошлого месяца')}</div>
          </div>
          <div className="mmo-card mmo-click" onClick={() => openOps(today)}>
            <div className="mmo-label">{tr('Расходы за месяц')}</div>
            <div className="mmo-big" style={{ color: colors.expense }}>{fmt(month.expense)}</div>
            <div className="mmo-sub">{change(an.vsPrev, false) ?? '—'} {an.vsPrev !== null && tr('к тем же дням прошлого месяца')}</div>
          </div>
          <div className="mmo-card">
            <div className="mmo-label">{tr('Итог месяца')}</div>
            <div className="mmo-big">{(month.income - month.expense > 0 ? '+' : month.income - month.expense < 0 ? '−' : '') + fmt(Math.abs(month.income - month.expense))}</div>
            <div className="mmo-sub">{month.income >= 0.5 ? tr('Отложено {v0}% дохода', { v0: Math.round(((month.income - month.expense) / month.income) * 100) }) : tr('Доходов в этом месяце пока нет')}</div>
          </div>
        </div>

        <div className="mmo-grid">
          <div className="mmo-card mmo-wide">
            <div className="mmo-head">
              <span>{tr('Бюджет / Лимит')}</span>
              <button className="mmd-link" onClick={goBudgets}>{tr('Настроить')}</button>
            </div>
            {limitOn ? (
              <>
                <div className="mmo-row">
                  <div><div className="mmo-label">{tr('Потрачено')}</div><div className="mmo-mid">{fmt(ov.spent)}</div></div>
                  <div><div className="mmo-label">{over ? tr('Сверх лимита') : tr('Осталось')}</div><div className="mmo-mid" style={{ color: over ? colors.expense : colors.success }}>{fmt(Math.abs(ov.limitLeft))}</div></div>
                  <div><div className="mmo-label">{tr('Лимит на месяц')}</div><div className="mmo-mid">{fmt(ov.limit)}</div></div>
                  <div><div className="mmo-label">{tr('Прогноз расходов')}</div><div className="mmo-mid" style={{ color: ov.forecast.limitLeft < 0 ? colors.expense : colors.text }}>{fmt(ov.forecast.spend)}</div></div>
                </div>
                <div className="mmo-progress"><div style={{ width: `${used * 100}%`, background: over ? colors.expense : used > 0.85 ? colors.warning : colors.success }} /></div>
                <div className="mmo-sub" style={{ marginTop: 6 }}>
                  {budgetMode(settings) === 'limit' ? tr('Режим: общий лимит') : budgetMode(settings) === 'budget' ? tr('Режим: бюджет по категориям') : tr('Режим: комбинированный')}
                </div>
              </>
            ) : (
              <div className="mmo-empty-cta">
                <div>{tr('Лимит не задан. Задайте сумму на месяц — здесь будет видно, сколько осталось и каким будет месяц при нынешнем темпе.')}</div>
                <button className="mmd-ghost" onClick={goBudgets}>{tr('Задать лимит')}</button>
              </div>
            )}
            <div className="mmo-free">
              <div>
                <div className="mmo-label">{tr('Свободно до {v0}', { v0: untilText })}</div>
                <div className="mmo-mid" style={{ color: ov.freeUntilIncome < 0 ? colors.expense : colors.text }}>{fmt(ov.freeUntilIncome)}</div>
              </div>
              <div>
                <div className="mmo-label">{tr('В день')}</div>
                <div className="mmo-mid">{fmt(Math.max(0, ov.perDay))}</div>
              </div>
              <div className="mmo-sub" style={{ flex: 1 }}>{tr('Деньги на счетах минус обязательные платежи до этой даты.')}{!settings.incomeDays?.length && ' ' + tr('Укажите дни дохода в «Бюджет / Лимит», чтобы считать до зарплаты.')}</div>
            </div>
          </div>

          <div className="mmo-card">
            <div className="mmo-head"><span>{tr('Обязательные платежи')}</span><span className="mmo-sub">{fmt(upcoming.reduce((s, p) => s + p.amount, 0))}</span></div>
            {upcoming.length === 0 ? (
              <div className="mmo-sub">{tr('В этом месяце больше нет ожидаемых обязательных платежей.')}</div>
            ) : upcoming.map(p => (
              <div key={p.category.id} className="mmo-line">
                <span className="mmo-dot" style={{ background: p.category.color }} />
                <span className="mmd-ellipsis" style={{ flex: 1 }}>{p.name}</span>
                <span className="mmo-sub" style={{ color: p.overdue ? colors.expense : undefined }}>{p.overdue ? tr('просрочен') : format(p.date, 'd MMM', { locale: dateLocale() })}</span>
                <span className="mmo-num">{fmt(p.amount)}</span>
              </div>
            ))}
          </div>

          <div className="mmo-card mmo-wide">
            <div className="mmo-head">
              <span>{tr('Доходы и расходы за 12 месяцев')}</span>
              <span className="mmo-legend"><i style={{ background: colors.income }} />{tr('Доходы')}<i style={{ background: colors.expense }} />{tr('Расходы')}</span>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" style={{ display: 'block' }}>
              {[0.25, 0.5, 0.75, 1].map(f => <line key={f} x1={0} x2={W} y1={(H - padB) * (1 - f)} y2={(H - padB) * (1 - f)} stroke="var(--sep)" strokeWidth={1} />)}
              {bars.map((b, i) => {
                const x = i * colW + colW / 2;
                const hi = ((H - padB) * b.income) / maxBar, he = ((H - padB) * b.expense) / maxBar;
                return (
                  <g key={i} style={{ cursor: 'pointer' }} onMouseEnter={() => setHoverBar(i)} onMouseLeave={() => setHoverBar(null)} onClick={() => openOps(b.date)}>
                    <rect x={i * colW} y={0} width={colW} height={H} fill={hoverBar === i ? 'var(--hover)' : 'transparent'} />
                    <rect x={x - bw - 1} y={H - padB - hi} width={bw} height={hi} rx={3} fill={colors.income} />
                    <rect x={x + 1} y={H - padB - he} width={bw} height={he} rx={3} fill={colors.expense} />
                    <text x={x} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--text3)">{format(b.date, 'LLL', { locale: dateLocale() })}</text>
                  </g>
                );
              })}
            </svg>
            <div className="mmo-sub" style={{ minHeight: 18 }}>
              {hoverBar !== null
                ? `${formatMonthYear(bars[hoverBar].date)}: ${tr('доходы')} ${fmt(bars[hoverBar].income)} · ${tr('расходы')} ${fmt(bars[hoverBar].expense)} · ${tr('итог')} ${fmt(bars[hoverBar].income - bars[hoverBar].expense)}`
                : tr('Нажмите на месяц, чтобы открыть его операции.')}
            </div>
          </div>

          <div className="mmo-card">
            <div className="mmo-head"><span>{tr('Крупные расходы месяца')}</span></div>
            {topCats.length === 0 ? <div className="mmo-sub">{tr('Расходов в этом месяце пока нет.')}</div> : topCats.map(([id, v]) => {
              const c = getCategoryById(id);
              return (
                <div key={id} className="mmo-cat" onClick={() => openOps(today, id)}>
                  <div className="mmo-line" style={{ padding: 0 }}>
                    <span className="mmo-dot" style={{ background: c?.color }} />
                    <span className="mmd-ellipsis" style={{ flex: 1 }}>{c?.name ?? '—'}</span>
                    <span className="mmo-num">{fmt(v)}</span>
                  </div>
                  <div className="mmo-progress thin"><div style={{ width: `${(v / topCats[0][1]) * 100}%`, background: c?.color ?? colors.expense }} /></div>
                </div>
              );
            })}
          </div>

          <div className="mmo-card mmo-full">
            <div className="mmo-head"><span>{tr('Последние операции')}</span><button className="mmd-link" onClick={() => openOps(today)}>{tr('Все операции')}</button></div>
            {recent.length === 0 ? <div className="mmo-sub">{tr('Нет операций')}</div> : (
              <table className="mmd-table">
                <tbody>
                  {recent.map(t => {
                    const transfer = t.type === 'transfer';
                    const plus = t.type === 'income' || t.isRefund || (t.type === 'adjustment' && t.amount > 0);
                    return (
                      <tr key={t.id} className="row" onDoubleClick={() => navigation.navigate('EditTransaction', { transactionId: t.id })}>
                        <td className="muted" style={{ width: 90 }}>{format(parseISO(t.date), 'd MMM', { locale: dateLocale() })}</td>
                        <td style={{ width: '30%' }}>{transfer ? tr('Перевод') : categoryLabel(t.categoryId)}</td>
                        <td className="muted">{[t.person, t.note].filter(Boolean).join(' · ')}</td>
                        <td className="muted" style={{ width: '18%' }}>{transfer ? `${txAccountName(t, accounts) ?? ''} → ${txAccountName(t, accounts, true) ?? ''}` : txAccountName(t, accounts) ?? ''}</td>
                        <td className="num" style={{ width: 140, color: transfer || t.type === 'adjustment' ? colors.transfer : plus ? colors.income : colors.expense }}>
                          {transfer ? '' : plus ? '+' : '−'}{formatAmount(Math.abs(t.amount), withSymbol(settings, t.currency))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const OVERVIEW_CSS = `
.mmo-scroll { flex:1; overflow:auto; padding:16px 20px 32px; }
.mmo-kpis { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:14px; margin-bottom:14px; }
.mmo-grid { display:grid; grid-template-columns:minmax(0,2fr) minmax(0,1fr); gap:14px; }
.mmo-full { grid-column:1 / -1; }
.mmo-card { background:var(--surface); border-radius:12px; padding:16px 18px; min-width:0; }
.mmo-click { cursor:pointer; }
.mmo-click:hover { outline:1px solid var(--border); }
.mmo-label { font-size:11px; font-weight:700; letter-spacing:0.4px; text-transform:uppercase; color:var(--text3); margin-bottom:4px; }
.mmo-big { font-size:24px; font-weight:700; font-variant-numeric:tabular-nums; letter-spacing:-0.3px; }
.mmo-mid { font-size:18px; font-weight:700; font-variant-numeric:tabular-nums; }
.mmo-sub { color:var(--text2); font-size:12px; margin-top:4px; line-height:1.45; }
.mmo-head { display:flex; align-items:center; justify-content:space-between; font-weight:700; font-size:15px; margin-bottom:12px; gap:10px; }
.mmo-row { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:12px; margin-bottom:12px; }
.mmo-progress { height:8px; border-radius:4px; background:var(--card-alt); overflow:hidden; }
.mmo-progress.thin { height:4px; margin-top:6px; }
.mmo-progress > div { height:100%; border-radius:4px; }
.mmo-free { display:flex; gap:28px; align-items:flex-end; margin-top:16px; padding-top:14px; border-top:1px solid var(--sep); }
.mmo-empty-cta { display:flex; gap:16px; align-items:center; color:var(--text2); line-height:1.45; }
.mmo-line { display:flex; align-items:center; gap:10px; padding:7px 0; }
.mmo-dot { width:9px; height:9px; border-radius:3px; flex-shrink:0; }
.mmo-num { font-weight:600; font-variant-numeric:tabular-nums; white-space:nowrap; }
.mmo-cat { padding:7px 8px; margin:0 -8px; border-radius:8px; cursor:pointer; }
.mmo-cat:hover { background:var(--hover); }
.mmo-legend { display:flex; align-items:center; gap:6px; font-size:12px; font-weight:400; color:var(--text2); }
.mmo-legend i { width:9px; height:9px; border-radius:3px; display:inline-block; margin-left:8px; }
@media (max-width: 1150px) { .mmo-kpis { grid-template-columns:repeat(2, minmax(0,1fr)); } .mmo-grid { grid-template-columns:minmax(0,1fr); } }
`;
