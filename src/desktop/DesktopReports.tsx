// The desktop «Аналитика» page (web build only): a ring and a list of categories with a drill-down
// into subcategories, and a table of categories by months. «Графики» shows the phone page.
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { format } from 'date-fns';
import type { Transaction } from '../types';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { getCategoryById, topCategoryId as topId } from '../data/categories';
import { useColors } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { signedAmount } from '../utils/amounts';
import { parseISO } from '../utils/dateUtils';
import { tr, dateLocale } from '../i18n';
import { ReportsScreen } from '../screens/ReportsScreen';
import { useDesktopStore, inPeriod } from './desktopStore';
import { cssVars, DESKTOP_CSS } from './desktopCss';
import { PeriodControls, usePeriodKeys } from './PeriodControls';

type Kind = 'expense' | 'income';
const FALLBACK = ['#F0574D', '#FF9F0A', '#FFD60A', '#30D158', '#40C8E0', '#0A84FF', '#5E5CE6', '#BF5AF2', '#FF375F', '#AC8E68'];

const num = (v: number) => Math.round(v).toLocaleString('ru-RU');

interface Group { id: string; name: string; color: string; amount: number; prev: number }

export function DesktopReportsView() {
  const colors = useColors();
  const navigation = useNavigation();
  const focused = useIsFocused();
  const all = useTransactionsStore(s => s.transactions);
  const settings = useSettingsStore(s => s.settings);
  useCategoriesStore(s => s.customCategories);
  const { periodKind, anchor } = useDesktopStore();
  const [kind, setKind] = useState<Kind>('expense');
  const [view, setView] = useState<'table' | 'charts'>('table');
  const [drillId, setDrillId] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  usePeriodKeys(focused && view === 'table');

  const prevAnchor = periodKind === 'year'
    ? new Date(anchor.getFullYear() - 1, anchor.getMonth(), 1)
    : new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1);

  // The key an operation is counted under: its top category, or inside a drilled one its own.
  const keyOf = (t: Transaction) => (drillId ? t.categoryId : topId(t.categoryId));
  const ofKind = useMemo(
    () => all.filter(t => t.type === kind && (!drillId || topId(t.categoryId) === drillId)),
    [all, kind, drillId],
  );

  const groups: Group[] = useMemo(() => {
    const map = new Map<string, Group>();
    const get = (id: string) => {
      let g = map.get(id);
      if (!g) {
        const c = getCategoryById(id);
        const own = drillId && id === drillId;
        g = {
          id,
          name: own ? tr('Без подкатегории') : c?.name ?? '—',
          color: c?.color ?? FALLBACK[map.size % FALLBACK.length],
          amount: 0, prev: 0,
        };
        map.set(id, g);
      }
      return g;
    };
    for (const t of ofKind) {
      const d = parseISO(t.date);
      if (inPeriod(d, periodKind, anchor)) get(keyOf(t)).amount += signedAmount(t);
      else if (inPeriod(d, periodKind, prevAnchor)) get(keyOf(t)).prev += signedAmount(t);
    }
    return [...map.values()].filter(g => Math.abs(g.amount) >= 0.5).sort((a, b) => b.amount - a.amount);
  }, [ofKind, periodKind, anchor, drillId]);

  // Subcategories can also be built in: a category has some when any operation or category says so.
  const subsOf = useMemo(() => {
    const set = new Set<string>();
    for (const t of all) { const c = getCategoryById(t.categoryId); if (c?.parentId) set.add(c.parentId); }
    for (const c of useCategoriesStore.getState().customCategories) if (c.parentId) set.add(c.parentId);
    return set;
  }, [all]);

  const total = groups.reduce((s, g) => s + g.amount, 0);
  const prevTotal = groups.reduce((s, g) => s + g.prev, 0);

  // ── months for the table ──
  const months = useMemo(() => {
    const start = periodKind === 'year' ? new Date(anchor.getFullYear(), 0, 1) : new Date(anchor.getFullYear(), anchor.getMonth() - 11, 1);
    return Array.from({ length: 12 }, (_, i) => new Date(start.getFullYear(), start.getMonth() + i, 1));
  }, [periodKind, anchor]);

  const pivot = useMemo(() => {
    const idx = (d: Date) => months.findIndex(m => m.getFullYear() === d.getFullYear() && m.getMonth() === d.getMonth());
    const rows = new Map<string, number[]>();
    for (const t of ofKind) {
      const i = idx(parseISO(t.date));
      if (i < 0) continue;
      const k = keyOf(t);
      if (!rows.has(k)) rows.set(k, Array(12).fill(0));
      rows.get(k)![i] += signedAmount(t);
    }
    const list = [...rows.entries()].map(([id, vals]) => ({ id, vals, sum: vals.reduce((a, b) => a + b, 0) }))
      .filter(r => Math.abs(r.sum) >= 0.5).sort((a, b) => b.sum - a.sum);
    const cols = Array(12).fill(0) as number[];
    for (const r of list) r.vals.forEach((v, i) => { cols[i] += v; });
    const max = Math.max(1, ...list.flatMap(r => r.vals));
    return { list, cols, max };
  }, [ofKind, months, drillId]);

  const nameOf = (id: string) => (drillId && id === drillId ? tr('Без подкатегории') : getCategoryById(id)?.name ?? '—');
  const colorOf = (id: string, i: number) => getCategoryById(id)?.color ?? FALLBACK[i % FALLBACK.length];

  /** Opens the operations table on these operations. */
  const openOps = (categoryId: string | null, month?: Date) => {
    const st = useDesktopStore.getState();
    st.setTypeFilter(kind);
    st.setCatFilter(categoryId ?? '');
    st.setAccountId(null);
    if (month) { st.setPeriodKind('month'); st.setAnchor(month); }
    navigation.navigate('Transactions' as never);
  };
  const clickGroup = (g: Group) => {
    if (!drillId && subsOf.has(g.id)) setDrillId(g.id); else openOps(g.id);
  };

  const accent = kind === 'expense' ? colors.expense : colors.income;
  const delta = (cur: number, prev: number) => {
    if (prev < 0.5) return null;
    const p = Math.round(((cur - prev) / prev) * 100);
    const worse = kind === 'expense' ? p > 0 : p < 0;
    return <span style={{ color: p === 0 ? colors.textTertiary : worse ? colors.expense : colors.success, fontSize: 12, fontWeight: 600 }}>{p > 0 ? '+' : ''}{p}%</span>;
  };
  const monthLabel = (d: Date) => format(d, months[0].getFullYear() !== months[11].getFullYear() ? 'LLL yy' : 'LLL', { locale: dateLocale() });
  const isAnchorMonth = (d: Date) => periodKind === 'month' && d.getFullYear() === anchor.getFullYear() && d.getMonth() === anchor.getMonth();

  return (
    <div className="mmd" style={cssVars(colors) as React.CSSProperties}>
      <style>{DESKTOP_CSS + REPORT_CSS}</style>
      <div className="mmd-top">
        {view === 'table' && <PeriodControls />}
        {view === 'table' && (
          <div className="mmd-seg">
            <button className={kind === 'expense' ? 'on' : ''} onClick={() => { setKind('expense'); setDrillId(null); }}>{tr('Расходы')}</button>
            <button className={kind === 'income' ? 'on' : ''} onClick={() => { setKind('income'); setDrillId(null); }}>{tr('Доходы')}</button>
          </div>
        )}
        <div className="mmd-seg" style={{ marginLeft: 'auto' }}>
          <button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')}>{tr('Категории')}</button>
          <button className={view === 'charts' ? 'on' : ''} onClick={() => setView('charts')}>{tr('Графики')}</button>
        </div>
        {/* The charts view has the same button in its own header. */}
        {view === 'table' && (
          <button className="mmd-icon-btn" title={tr('Спросить ИИ о финансах')} aria-label={tr('Спросить ИИ о финансах')}
            onClick={() => navigation.navigate('AskAI' as never)}>
            <MaterialIcons name="auto-awesome" size={20} color={colors.primary} />
          </button>
        )}
      </div>

      {view === 'charts' ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', justifyContent: 'center' }}>
          <View style={{ flex: 1, maxWidth: 1040 }}><ReportsScreen /></View>
        </div>
      ) : (
        <div className="mmr-scroll">
          <div className="mmr-crumbs">
            <button className={'mmd-link' + (drillId ? '' : ' mmr-crumb-on')} onClick={() => setDrillId(null)}>{tr('Все категории')}</button>
            {drillId && <><span className="muted">›</span><span className="mmr-crumb-on">{getCategoryById(drillId)?.name ?? '—'}</span></>}
          </div>

          <div className="mmr-card mmr-split">
            <Donut groups={groups} total={total} hover={hover} setHover={setHover} onClick={clickGroup}
              center={formatAmount(total, settings)} sub={kind === 'expense' ? tr('Расходы') : tr('Доходы')} accent={accent} empty={colors.cardAlt} />
            <div className="mmr-list">
              <div className="mmr-list-head">
                <span>{tr('Категория')}</span>
                <span style={{ textAlign: 'right' }}>{tr('Сумма')}</span>
                <span style={{ textAlign: 'right' }}>%</span>
                <span style={{ textAlign: 'right' }}>{periodKind === 'year' ? tr('К прошлому году') : tr('К прошлому месяцу')}</span>
                <span />
              </div>
              {groups.length === 0 && <div className="mmd-empty" style={{ padding: 30 }}>{tr('Нет операций')}</div>}
              {groups.map(g => {
                const share = total > 0 ? (g.amount / total) * 100 : 0;
                return (
                  <div key={g.id} className={'mmr-row' + (hover === g.id ? ' hot' : '')} onMouseEnter={() => setHover(g.id)} onMouseLeave={() => setHover(null)} onClick={() => clickGroup(g)}>
                    <span className="mmr-name">
                      <i style={{ background: g.color }} />
                      <span className="mmd-ellipsis">{g.name}</span>
                      {!drillId && subsOf.has(g.id) && <MaterialIcons name="chevron-right" size={16} color={colors.textTertiary} />}
                    </span>
                    <span className="num">{formatAmount(g.amount, settings)}</span>
                    <span className="num muted">{share.toFixed(share < 10 ? 1 : 0)}%</span>
                    <span className="num">{delta(g.amount, g.prev)}</span>
                    <button className="mmd-icon-btn" title={tr('Операции')} onClick={e => { e.stopPropagation(); openOps(g.id); }}>
                      <MaterialIcons name="receipt-long" size={16} color={colors.textSecondary} />
                    </button>
                    <div className="mmr-bar"><div style={{ width: `${Math.max(0, Math.min(100, share))}%`, background: g.color }} /></div>
                  </div>
                );
              })}
              {groups.length > 0 && (
                <div className="mmr-row mmr-total">
                  <span>{tr('Итого')}</span>
                  <span className="num">{formatAmount(total, settings)}</span>
                  <span />
                  <span className="num">{delta(total, prevTotal)}</span>
                  <span />
                </div>
              )}
            </div>
          </div>

          <div className="mmr-card">
            <div className="mmr-title">{tr('По месяцам')}<span className="muted" style={{ fontWeight: 400, marginLeft: 8 }}>{tr('Нажмите на сумму, чтобы открыть операции')}</span></div>
            <div style={{ overflowX: 'auto' }}>
              <table className="mmd-table mmr-pivot">
                <thead>
                  <tr>
                    <th style={{ width: 180 }}>{tr('Категория')}</th>
                    {months.map(m => <th key={m.toISOString()} className={isAnchorMonth(m) ? 'cur' : ''} style={{ textAlign: 'right' }}>{monthLabel(m)}</th>)}
                    <th style={{ textAlign: 'right' }}>{tr('Итого')}</th>
                    <th style={{ textAlign: 'right' }}>{tr('В среднем')}</th>
                  </tr>
                </thead>
                <tbody>
                  {pivot.list.map((r, ri) => {
                    const active = r.vals.filter(v => Math.abs(v) >= 0.5).length;
                    return (
                      <tr key={r.id} className="row">
                        <td><span className="mmr-name"><i style={{ background: colorOf(r.id, ri) }} /><span className="mmd-ellipsis">{nameOf(r.id)}</span></span></td>
                        {r.vals.map((v, i) => (
                          <td key={i} className={'num mmr-cell' + (isAnchorMonth(months[i]) ? ' cur' : '')}
                            style={v > 0 ? { background: `color-mix(in srgb, ${accent} ${Math.round(4 + (v / pivot.max) * 22)}%, transparent)` } : undefined}
                            onClick={() => Math.abs(v) >= 0.5 && openOps(r.id, months[i])}>
                            {Math.abs(v) >= 0.5 ? num(v) : <span className="muted">·</span>}
                          </td>
                        ))}
                        <td className="num">{num(r.sum)}</td>
                        <td className="num muted">{num(r.sum / Math.max(1, active))}</td>
                      </tr>
                    );
                  })}
                  {pivot.list.length === 0 && <tr><td colSpan={15} className="mmd-empty">{tr('Нет операций')}</td></tr>}
                </tbody>
                {pivot.list.length > 0 && (
                  <tfoot>
                    <tr>
                      <td>{tr('Итого')}</td>
                      {pivot.cols.map((v, i) => <td key={i} className={'num' + (isAnchorMonth(months[i]) ? ' cur' : '')}>{Math.abs(v) >= 0.5 ? num(v) : '·'}</td>)}
                      <td className="num">{num(pivot.cols.reduce((a, b) => a + b, 0))}</td>
                      <td className="num muted">{num(pivot.cols.reduce((a, b) => a + b, 0) / Math.max(1, pivot.cols.filter(v => Math.abs(v) >= 0.5).length))}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <div className="mmd-hint">{tr('«В среднем» — среднее по месяцам, в которых были операции.')}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function Donut({ groups, total, hover, setHover, onClick, center, sub, accent, empty }: {
  groups: Group[]; total: number; hover: string | null; setHover: (id: string | null) => void; onClick: (g: Group) => void;
  center: string; sub: string; accent: string; empty: string;
}) {
  const size = 240, c = size / 2, outer = 108, inner = 70;
  const positive = groups.filter(g => g.amount > 0);
  const sum = positive.reduce((s, g) => s + g.amount, 0);
  let angle = -90;
  const pt = (r: number, deg: number) => [c + r * Math.cos((deg * Math.PI) / 180), c + r * Math.sin((deg * Math.PI) / 180)];
  const hovered = positive.find(g => g.id === hover);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0 }}>
      {sum <= 0 && <circle cx={c} cy={c} r={(outer + inner) / 2} fill="none" stroke={empty} strokeWidth={outer - inner} />}
      {positive.map(g => {
        const sweep = (g.amount / sum) * 360;
        const a0 = angle, a1 = angle + Math.min(sweep, 359.99);
        angle += sweep;
        const grow = hover === g.id ? 6 : 0;
        const [x0, y0] = pt(outer + grow, a0), [x1, y1] = pt(outer + grow, a1);
        const [x2, y2] = pt(inner, a1), [x3, y3] = pt(inner, a0);
        const large = a1 - a0 > 180 ? 1 : 0;
        const d = `M${x0},${y0} A${outer + grow},${outer + grow} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${inner},${inner} 0 ${large} 0 ${x3},${y3} Z`;
        return (
          <path key={g.id} d={d} fill={g.color} stroke="var(--surface)" strokeWidth={1.5} style={{ cursor: 'pointer', opacity: hover && hover !== g.id ? 0.55 : 1, transition: 'opacity .15s' }}
            onMouseEnter={() => setHover(g.id)} onMouseLeave={() => setHover(null)} onClick={() => onClick(g)} />
        );
      })}
      <text x={c} y={c - 4} textAnchor="middle" fontSize={hovered ? 15 : 17} fontWeight={700} fill="var(--text)">
        {hovered ? hovered.name : center}
      </text>
      <text x={c} y={c + 16} textAnchor="middle" fontSize={12} fill={hovered ? accent : 'var(--text2)'}>
        {hovered ? `${Math.round((hovered.amount / Math.max(1, total)) * 100)}%` : sub}
      </text>
    </svg>
  );
}

const REPORT_CSS = `
.mmr-scroll { flex:1; overflow:auto; padding:16px 20px 32px; display:flex; flex-direction:column; gap:16px; }
.mmr-card { background:var(--surface); border-radius:12px; padding:18px; }
.mmr-split { display:flex; gap:28px; align-items:flex-start; }
.mmr-title { font-weight:700; font-size:15px; margin-bottom:10px; }
.mmr-crumbs { display:flex; align-items:center; gap:6px; font-size:14px; }
.mmr-crumb-on { font-weight:700; color:var(--text) !important; }
.mmr-list { flex:1; min-width:0; }
.mmr-list-head, .mmr-row { display:grid; grid-template-columns: minmax(140px,1fr) 130px 60px 130px 34px; align-items:center; column-gap:12px; }
.mmr-list-head { font-size:11px; font-weight:700; letter-spacing:0.4px; text-transform:uppercase; color:var(--text3); padding:0 8px 8px; border-bottom:1px solid var(--sep); }
.mmr-row { padding:6px 8px 10px; border-radius:8px; cursor:pointer; position:relative; }
.mmr-row:hover, .mmr-row.hot { background:var(--hover); }
.mmr-row .num { text-align:right; font-variant-numeric:tabular-nums; font-weight:600; }
.mmr-row .muted, .mmr-scroll .muted { color:var(--text2); font-weight:400; }
.mmr-bar { grid-column: 1 / -1; height:4px; border-radius:2px; background:var(--card-alt); margin-top:6px; overflow:hidden; }
.mmr-bar > div { height:100%; border-radius:2px; }
.mmr-total { cursor:default; font-weight:700; border-top:1px solid var(--sep); border-radius:0; margin-top:4px; padding-top:10px; }
.mmr-total:hover { background:transparent; }
.mmr-name { display:flex; align-items:center; gap:8px; min-width:0; }
.mmr-name > i { width:9px; height:9px; border-radius:3px; flex-shrink:0; }
.mmr-pivot { table-layout:auto; min-width:900px; }
.mmr-pivot th { background:var(--surface); }
.mmr-pivot th, .mmr-pivot td { padding:0 8px; }
.mmr-pivot th.cur, .mmr-pivot td.cur { box-shadow: inset 1px 0 var(--primary), inset -1px 0 var(--primary); }
.mmr-cell { cursor:pointer; }
.mmr-cell:hover { outline:1px solid var(--primary); outline-offset:-1px; }
.mmr-pivot tfoot td { font-weight:700; height:38px; border-top:1px solid var(--border); }
`;
