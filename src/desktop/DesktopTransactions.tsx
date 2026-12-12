// The desktop «Операции» page, in plain HTML (web build only): a sortable table with a filter row,
// a panel on the right that edits the selected operation or several at once, a right-click menu
// and keyboard shortcuts.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { format } from 'date-fns';
import type { RootStackParamList, Transaction } from '../types';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { getCategoryById, getExpenseCategories, getIncomeCategories } from '../data/categories';
import { useColors } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { withSymbol } from '../utils/currency';
import { signedAmount } from '../utils/amounts';
import { parseISO } from '../utils/dateUtils';
import { PeriodControls } from './PeriodControls';
import { Alert } from '../components/AppAlert';
import { tr, dateLocale } from '../i18n';
import { useDesktopStore, inPeriod } from './desktopStore';
import { cssVars, DESKTOP_CSS } from './desktopCss';

type Nav = NativeStackNavigationProp<RootStackParamList>;
import type { TypeFilter } from './desktopStore';
import { txAccountName } from '../utils/accountNames';
type SortKey = 'date' | 'category' | 'note' | 'account' | 'amount';
const ROW_LIMIT = 1500;

const isField = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

/** «Еда › Кафе» for a subcategory, the name for a top category. */
export function categoryLabel(id: string): string {
  const c = getCategoryById(id);
  if (!c) return '—';
  const parent = c.parentId ? getCategoryById(c.parentId) : undefined;
  return parent ? `${parent.name} › ${c.name}` : c.name;
}

/** The categories of a type, each top category followed by its subcategories. */
export function categoryOptions(type: 'expense' | 'income'): { id: string; label: string }[] {
  const all = type === 'income' ? getIncomeCategories() : getExpenseCategories();
  const out: { id: string; label: string }[] = [];
  for (const top of all.filter(c => !c.parentId)) {
    out.push({ id: top.id, label: top.name });
    for (const sub of all.filter(c => c.parentId === top.id)) out.push({ id: sub.id, label: `   ${sub.name}` });
  }
  return out;
}

/** An operation's effect on the money: income plus, spending minus, transfers nothing. */
const net = (t: Transaction) => (t.type === 'income' ? signedAmount(t) : t.type === 'expense' ? -signedAmount(t) : 0);

export function DesktopTransactionsView() {
  const colors = useColors();
  const navigation = useNavigation<Nav>();
  const focused = useIsFocused();
  const all = useTransactionsStore(s => s.transactions);
  const accounts = useAccountsStore(s => s.accounts);
  const settings = useSettingsStore(s => s.settings);
  useCategoriesStore(s => s.customCategories); // names and colours follow edits
  const { periodKind, anchor, accountId, shiftPeriod, setAccountId, typeFilter, catFilter, setTypeFilter, setCatFilter } = useDesktopStore();

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: -1 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lastClicked, setLastClicked] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef({ shown: [] as Transaction[], selected: new Set<string>(), selTx: [] as Transaction[], lastClicked: null as string | null, menu: null as { x: number; y: number } | null });
  const tableRef = useRef<HTMLDivElement>(null);

  const accountName = (t: Transaction, to = false) => txAccountName(t, accounts, to) ?? (to && !t.toAccountId ? '' : '?');
  const searching = query.trim().length > 0;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = all.filter(t => {
      if (accountId && t.accountId !== accountId && t.toAccountId !== accountId) return false;
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (catFilter && t.categoryId !== catFilter && getCategoryById(t.categoryId)?.parentId !== catFilter) return false;
      // A search looks through every period, like on the phone.
      if (!q) return inPeriod(parseISO(t.date), periodKind, anchor);
      const hay = [categoryLabel(t.categoryId), t.note, t.detail, t.person, accountName(t), accountName(t, true), String(t.amount)]
        .filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
    const key = (t: Transaction): string | number => {
      switch (sort.key) {
        case 'amount': return net(t) || t.amount;
        case 'category': return t.type === 'transfer' ? tr('Перевод') : categoryLabel(t.categoryId);
        case 'account': return accountName(t);
        case 'note': return t.note || t.detail || '';
        default: return t.date;
      }
    };
    return list.sort((a, b) => {
      const ka = key(a), kb = key(b);
      const c = typeof ka === 'number' && typeof kb === 'number' ? ka - kb : String(ka).localeCompare(String(kb));
      return (c || b.date.localeCompare(a.date)) * (c ? sort.dir : 1);
    });
  }, [all, accountId, typeFilter, catFilter, query, periodKind, anchor, sort, accounts]);

  const shown = rows.length > ROW_LIMIT ? rows.slice(0, ROW_LIMIT) : rows;
  const selTx = useMemo(() => all.filter(t => selected.has(t.id)), [all, selected]);

  // Keep the selection to operations that still exist and are on screen.
  useEffect(() => {
    const visible = new Set(rows.map(t => t.id));
    setSelected(s => {
      const next = new Set([...s].filter(id => visible.has(id)));
      return next.size === s.size ? s : next;
    });
  }, [rows]);

  const totals = useMemo(() => {
    let income = 0, expense = 0;
    for (const t of rows) {
      if (t.type === 'income') income += signedAmount(t);
      else if (t.type === 'expense') expense += signedAmount(t);
    }
    return { income, expense };
  }, [rows]);

  const selSum = useMemo(() => selTx.reduce((s, t) => s + net(t), 0), [selTx]);

  const fmt = (v: number) => formatAmount(v, settings);
  const fmtSigned = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + formatAmount(Math.abs(v), settings);

  // ── selection ──
  const clickRow = (e: React.MouseEvent, id: string) => {
    if (e.shiftKey && lastClicked) {
      const ids = shown.map(t => t.id);
      const [a, b] = [ids.indexOf(lastClicked), ids.indexOf(id)].sort((x, y) => x - y);
      if (a >= 0) {
        const range = ids.slice(a, b + 1);
        setSelected(s => new Set([...(e.ctrlKey || e.metaKey ? s : []), ...range]));
        return;
      }
    }
    if (e.ctrlKey || e.metaKey) {
      setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    } else {
      setSelected(new Set([id]));
    }
    setLastClicked(id);
  };
  const toggleOne = (id: string) => {
    setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    setLastClicked(id);
  };
  const allChecked = shown.length > 0 && shown.every(t => selected.has(t.id));

  const deleteSelected = () => {
    const ids = [...stateRef.current.selected];
    if (!ids.length) return;
    const store = useTransactionsStore.getState();
    const go = () => { if (ids.length === 1) store.remove(ids[0]); else store.bulkRemove(ids); setSelected(new Set()); };
    if (ids.length === 1) { go(); return; }
    Alert.alert(tr('Удалить операции?'), tr('Будет удалено операций: {v0}. Вернуть их можно сочетанием Ctrl+Z.', { v0: ids.length }), [
      { text: tr('Отмена'), style: 'cancel' },
      { text: tr('Удалить'), style: 'destructive', onPress: go },
    ]);
  };

  const openForm = (t: Transaction) => navigation.navigate('EditTransaction', { transactionId: t.id });
  const copyOf = (t: Transaction) => navigation.navigate('AddTransaction', {
    prefill: { type: t.type, amount: t.amount, categoryId: t.categoryId, accountId: t.accountId, toAccountId: t.toAccountId, note: t.note, isCopy: true },
  });

  // ── keyboard ──
  stateRef.current = { shown, selected, selTx, lastClicked, menu };
  useEffect(() => {
    if (!focused) return;
    const onKey = (e: KeyboardEvent) => {
      const { shown, selected, selTx, lastClicked, menu } = stateRef.current;
      const mod = e.ctrlKey || e.metaKey;
      const inField = isField(e.target);
      if (mod && e.code === 'KeyF') {
        e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); return;
      }
      if (e.key === 'Escape') {
        if (menu) { setMenu(null); return; }
        if (inField) { (e.target as HTMLElement).blur(); if (e.target === searchRef.current) setQuery(''); return; }
        setSelected(new Set()); return;
      }
      if (inField) return;
      if (mod && e.code === 'KeyA') { e.preventDefault(); setSelected(new Set(shown.map(t => t.id))); return; }
      if (e.key === 'Delete') { e.preventDefault(); deleteSelected(); return; }
      if (e.key === 'Enter' && selTx.length === 1) { e.preventDefault(); openForm(selTx[0]); return; }
      if (!mod && !e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault(); shiftPeriod(e.key === 'ArrowLeft' ? -1 : 1); return;
      }
      if (!mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        if (!shown.length) return;
        const ids = shown.map(t => t.id);
        const cur = lastClicked && selected.has(lastClicked) ? ids.indexOf(lastClicked) : -1;
        const next = cur < 0 ? (e.key === 'ArrowDown' ? 0 : ids.length - 1) : Math.max(0, Math.min(ids.length - 1, cur + (e.key === 'ArrowDown' ? 1 : -1)));
        const id = ids[next];
        setSelected(e.shiftKey ? new Set([...selected, id]) : new Set([id]));
        setLastClicked(id);
        document.querySelector(`[data-txid="${id}"]`)?.scrollIntoView({ block: 'nearest' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focused]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('blur', close);
    return () => { window.removeEventListener('click', close); window.removeEventListener('blur', close); };
  }, [menu]);

  const onContextMenu = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    if (!selected.has(id)) { setSelected(new Set([id])); setLastClicked(id); }
    setMenu({ x: Math.min(e.clientX, window.innerWidth - 220), y: Math.min(e.clientY, window.innerHeight - 200) });
  };

  const sortBy = (key: SortKey) => setSort(s => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === 'date' || key === 'amount' ? -1 : 1 }));
  const arrow = (key: SortKey) => (sort.key === key ? (sort.dir === 1 ? ' ↑' : ' ↓') : '');

  const filterCats = useMemo(() => {
    if (typeFilter === 'transfer') return [];
    if (typeFilter === 'income') return categoryOptions('income');
    if (typeFilter === 'expense') return categoryOptions('expense');
    return [...categoryOptions('expense'), ...categoryOptions('income')];
  }, [typeFilter, settings]);

  const filtersOn = typeFilter !== 'all' || !!catFilter || !!accountId;
  const showYear = periodKind === 'year' || searching;
  const dateText = (iso: string) => {
    const d = parseISO(iso);
    return format(d, showYear && d.getFullYear() !== new Date().getFullYear() ? 'd MMM yyyy' : 'd MMM', { locale: dateLocale() });
  };

  return (
    <div className="mmd" style={cssVars(colors) as React.CSSProperties}>
      <style>{DESKTOP_CSS}</style>

      <div className="mmd-top">
        <PeriodControls />
        <div className="mmd-search">
          <MaterialIcons name="search" size={18} color={colors.textTertiary} />
          <input ref={searchRef} value={query} onChange={e => setQuery(e.target.value)} placeholder={tr('Поиск по всем операциям')} />
          {searching
            ? <button className="mmd-icon-btn" style={{ width: 22, height: 22 }} onClick={() => setQuery('')}><MaterialIcons name="close" size={16} color={colors.textTertiary} /></button>
            : <span className="mmd-kbd">Ctrl F</span>}
        </div>
        <button className="mmd-primary" onClick={() => navigation.navigate('AddTransaction', accountId ? { accountId } : undefined)} title="Ctrl+N">
          <MaterialIcons name="add" size={18} color="#FFFFFF" />{tr('Операция')}
        </button>
      </div>

      <div className="mmd-filters">
        <div className="mmd-seg">
          {(['all', 'expense', 'income', 'transfer'] as TypeFilter[]).map(k => (
            <button key={k} className={typeFilter === k ? 'on' : ''} onClick={() => { setTypeFilter(k); setCatFilter(''); }}>
              {tr(k === 'all' ? 'Все' : k === 'expense' ? 'Расходы' : k === 'income' ? 'Доходы' : 'Переводы')}
            </button>
          ))}
        </div>
        <select className="mmd-select" value={catFilter} onChange={e => setCatFilter(e.target.value)} disabled={typeFilter === 'transfer'}>
          <option value="">{tr('Все категории')}</option>
          {filterCats.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <select className="mmd-select" value={accountId ?? ''} onChange={e => setAccountId(e.target.value || null)}>
          <option value="">{tr('Все счета')}</option>
          {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        {filtersOn && <button className="mmd-link" onClick={() => { setTypeFilter('all'); setCatFilter(''); setAccountId(null); }}>{tr('Сбросить')}</button>}
      </div>

      <div className="mmd-totals">
        <div><span className="mmd-total-label">{tr('Доходы')}</span><span className="mmd-total-value" style={{ color: colors.income }}>{fmt(totals.income)}</span></div>
        <div><span className="mmd-total-label">{tr('Расходы')}</span><span className="mmd-total-value" style={{ color: colors.expense }}>{fmt(totals.expense)}</span></div>
        <div><span className="mmd-total-label">{tr('Итого')}</span><span className="mmd-total-value">{fmtSigned(totals.income - totals.expense)}</span></div>
        {searching && <div style={{ color: colors.textTertiary }}>{tr('Поиск идёт по всем периодам. Esc — очистить.')}</div>}
        <div style={{ marginLeft: 'auto', color: colors.textSecondary }}>
          {selected.size > 1
            ? tr('Выбрано {v0} · сумма {v1}', { v0: selected.size, v1: fmtSigned(selSum) })
            : tr('Операций: {v0}', { v0: rows.length })}
        </div>
      </div>

      <div className="mmd-body">
        <div className="mmd-table-wrap" ref={tableRef}>
          {shown.length === 0 ? (
            <div className="mmd-empty">{searching ? tr('Ничего не найдено') : tr('Нет операций')}</div>
          ) : (
            <table className="mmd-table">
              <colgroup>
                <col style={{ width: 36 }} /><col style={{ width: 110 }} /><col style={{ width: '26%' }} /><col /><col style={{ width: '16%' }} /><col style={{ width: 150 }} />
              </colgroup>
              <thead>
                <tr>
                  <th><input type="checkbox" className="mmd-check" checked={allChecked} onChange={() => setSelected(allChecked ? new Set() : new Set(shown.map(t => t.id)))} /></th>
                  <th className="sortable" onClick={() => sortBy('date')}>{tr('Дата')}{arrow('date')}</th>
                  <th className="sortable" onClick={() => sortBy('category')}>{tr('Категория')}{arrow('category')}</th>
                  <th className="sortable" onClick={() => sortBy('note')}>{tr('Описание')}{arrow('note')}</th>
                  <th className="sortable" onClick={() => sortBy('account')}>{tr('Счёт')}{arrow('account')}</th>
                  <th className="sortable" style={{ textAlign: 'right' }} onClick={() => sortBy('amount')}>{tr('Сумма')}{arrow('amount')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(t => {
                  const cat = getCategoryById(t.categoryId);
                  const parent = cat?.parentId ? getCategoryById(cat.parentId) : undefined;
                  const transfer = t.type === 'transfer';
                  // With one account picked, a transfer is money coming into it (blue, plus) or going out (red, minus).
                  const way = transfer && accountId && t.accountId !== t.toAccountId
                    ? (t.toAccountId === accountId ? 'in' : t.accountId === accountId ? 'out' : null) : null;
                  const plus = way === 'in' || (!way && (t.type === 'income' || t.isRefund || (t.type === 'adjustment' && t.amount > 0)));
                  const color = way ? (way === 'in' ? colors.income : colors.expense)
                    : transfer || t.type === 'adjustment' ? colors.transfer : plus ? colors.income : colors.expense;
                  const shownAmount = way === 'in' ? t.toAmount ?? t.amount : t.amount;
                  const shownCurrency = way === 'in' ? accounts.find(a => a.id === accountId)?.currency : t.currency;
                  const desc = [t.isRefund ? tr('Возврат') : '', t.person, t.note].filter(Boolean).join(' · ');
                  return (
                    <tr key={t.id} data-txid={t.id} className={'row' + (selected.has(t.id) ? ' sel' : '')}
                      onClick={e => clickRow(e, t.id)} onDoubleClick={() => openForm(t)} onContextMenu={e => onContextMenu(e, t.id)}>
                      <td onClick={e => e.stopPropagation()}><input type="checkbox" className="mmd-check" checked={selected.has(t.id)} onChange={() => toggleOne(t.id)} /></td>
                      <td className="muted">{dateText(t.date)}</td>
                      <td>
                        <div className="mmd-cat">
                          <div className="mmd-cat-icon" style={{ background: transfer ? colors.transfer : (parent?.color ?? cat?.color ?? colors.textTertiary) }}>
                            <MaterialIcons name={(transfer ? 'swap-horiz' : (cat?.icon ?? parent?.icon ?? 'label')) as any} size={14} color="#FFFFFF" />
                          </div>
                          <span className="mmd-ellipsis">{transfer ? tr('Перевод') : categoryLabel(t.categoryId)}</span>
                        </div>
                      </td>
                      <td title={[desc, t.detail].filter(Boolean).join('\n')}>
                        <span>{desc || (t.detail ? '' : '—')}</span>
                        {t.detail ? <span className="muted">{desc ? ' · ' : ''}{t.detail}</span> : null}
                      </td>
                      <td className="muted">{transfer ? `${accountName(t)} → ${accountName(t, true)}` : accountName(t)}</td>
                      <td className="num" style={{ color }}>
                        {transfer && !way ? '' : plus ? '+' : '−'}{formatAmount(Math.abs(shownAmount), withSymbol(settings, shownCurrency))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {rows.length > ROW_LIMIT && <div className="mmd-note">{tr('Показаны первые {v0}. Уточните период или фильтр.', { v0: ROW_LIMIT })}</div>}
        </div>

        <div className="mmd-panel">
          {selTx.length === 1 ? (
            <EditPanel key={selTx[0].id} t={selTx[0]} onOpenForm={openForm} onCopy={copyOf} onDelete={deleteSelected} />
          ) : selTx.length > 1 ? (
            <BulkPanel items={selTx} sum={selSum} onDelete={deleteSelected} onClear={() => setSelected(new Set())} />
          ) : (
            <HelpPanel />
          )}
        </div>
      </div>

      {menu && selTx.length > 0 && (
        <div className="mmd-menu" style={{ left: menu.x, top: menu.y }} onClick={e => e.stopPropagation()}>
          {selTx.length === 1 ? (
            <>
              <button onClick={() => { setMenu(null); openForm(selTx[0]); }}>{tr('Открыть форму')}<span className="mmd-kbd">Enter</span></button>
              <button onClick={() => { setMenu(null); copyOf(selTx[0]); }}>{tr('Копировать')}</button>
              <button onClick={() => { setMenu(null); useTransactionsStore.getState().toggleFavorite(selTx[0].id); }}>
                {selTx[0].isFavorite ? tr('Убрать из избранного') : tr('В избранное')}
              </button>
              <hr />
              <button className="mmd-danger" onClick={() => { setMenu(null); deleteSelected(); }}>{tr('Удалить')}<span className="mmd-kbd">Del</span></button>
            </>
          ) : (
            <button className="mmd-danger" onClick={() => { setMenu(null); deleteSelected(); }}>{tr('Удалить выбранные ({v0})', { v0: selTx.length })}<span className="mmd-kbd">Del</span></button>
          )}
        </div>
      )}
    </div>
  );
}

// ── the right panel ──

function HelpPanel() {
  const keys: [string, string][] = [
    ['Ctrl N', 'Новая операция'],
    ['Ctrl F', 'Поиск'],
    ['← →', 'Предыдущий / следующий период'],
    ['↑ ↓', 'Выбор строки'],
    ['Shift / Ctrl + клик', 'Выбрать несколько'],
    ['Ctrl A', 'Выбрать все'],
    ['Enter', 'Открыть форму'],
    ['Del', 'Удалить'],
    ['Ctrl Z', 'Отменить последнее действие'],
    ['Esc', 'Снять выбор'],
    ['Backspace', 'Назад'],
    ['F11', 'Полный экран (Esc — выйти)'],
  ];
  return (
    <div>
      <h3>{tr('Выберите операцию')}</h3>
      <div className="mmd-hint">{tr('Справа можно изменить её сумму, категорию, счёт, дату и описание. Правый клик открывает меню.')}</div>
      <div className="mmd-keys">
        {keys.map(([k, v]) => (
          <React.Fragment key={k}><span className="mmd-kbd" style={{ justifySelf: 'start' }}>{tr(k)}</span><span>{tr(v)}</span></React.Fragment>
        ))}
      </div>
    </div>
  );
}

const localDay = (iso: string) => format(parseISO(iso), 'yyyy-MM-dd');

function EditPanel({ t, onOpenForm, onCopy, onDelete }: {
  t: Transaction; onOpenForm: (t: Transaction) => void; onCopy: (t: Transaction) => void; onDelete: () => void;
}) {
  const colors = useColors();
  const accounts = useAccountsStore(s => s.accounts);
  const settings = useSettingsStore(s => s.settings);
  const transfer = t.type === 'transfer';
  const auto = !!t.recurring && t.recurring !== 'none';
  // Moving an operation is only offered to accounts in the same currency: its amount stays as it is.
  const accCurrency = (id?: string) => accounts.find(a => a.id === id)?.currency || settings.currency;
  const sameCurrency = (id?: string) => accounts.filter(a => (a.currency || settings.currency) === accCurrency(id));

  const initial = useMemo(() => ({
    amount: String(t.amount), date: localDay(t.date), categoryId: t.categoryId, accountId: t.accountId,
    toAccountId: t.toAccountId ?? '', note: t.note ?? '', detail: t.detail ?? '',
  }), [t]);
  const [f, setF] = useState(initial);
  useEffect(() => setF(initial), [initial]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(s => ({ ...s, [k]: v }));

  const amountNum = Number(f.amount.replace(/\s/g, '').replace(',', '.'));
  const amountOk = Number.isFinite(amountNum) && amountNum > 0;
  const dirty = (Object.keys(f) as (keyof typeof f)[]).some(k => f[k] !== initial[k]);
  const cats = useMemo(() => {
    if (transfer) return [];
    const list = categoryOptions(t.type === 'income' ? 'income' : 'expense');
    return list.some(o => o.id === t.categoryId) ? list : [{ id: t.categoryId, label: categoryLabel(t.categoryId) }, ...list];
  }, [t.type, t.categoryId, transfer]);

  const save = () => {
    if (!dirty || !amountOk) return;
    const data: Partial<Transaction> = { note: f.note, detail: f.detail };
    if (amountNum !== t.amount) Object.assign(data, { amount: amountNum, origAmount: undefined, origCurrency: undefined });
    if (f.date !== initial.date) {
      const old = parseISO(t.date);
      const [y, m, d] = f.date.split('-').map(Number);
      data.date = new Date(y, m - 1, d, old.getHours(), old.getMinutes(), old.getSeconds()).toISOString();
    }
    if (f.categoryId !== t.categoryId) data.categoryId = f.categoryId;
    if (f.accountId !== t.accountId) data.accountId = f.accountId;
    if (transfer && f.toAccountId !== (t.toAccountId ?? '')) data.toAccountId = f.toAccountId;
    useTransactionsStore.getState().update(t.id, data);
  };
  const onEnter = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement && !e.ctrlKey)) { e.preventDefault(); save(); } };

  const typeLabel = transfer ? tr('Перевод') : t.type === 'income' ? tr('Доход') : t.isRefund ? tr('Возврат') : tr('Расход');
  const typeColor = transfer ? colors.transfer : t.type === 'income' || t.isRefund ? colors.income : colors.expense;
  const amountLocked = transfer && t.toAmount !== undefined && t.toAmount !== t.amount;

  return (
    <div onKeyDown={onEnter}>
      <span className="mmd-pill" style={{ background: typeColor + '29', color: typeColor }}>{typeLabel}</span>
      <h3 style={{ marginTop: 8 }}>{transfer ? tr('Перевод') : categoryLabel(t.categoryId)}</h3>

      <label className="mmd-field"><span>{tr('Сумма')} ({accCurrency(t.accountId)})</span>
        <input className="mmd-input" value={f.amount} disabled={amountLocked} onChange={e => set('amount', e.target.value)} inputMode="decimal"
          style={!amountOk ? { borderColor: colors.expense } : undefined} />
      </label>
      {amountLocked && <div className="mmd-hint">{tr('Перевод между валютами меняется в полной форме.')}</div>}

      <label className="mmd-field"><span>{tr('Дата')}</span>
        <input className="mmd-input" type="date" value={f.date} disabled={auto} onChange={e => e.target.value && set('date', e.target.value)} />
      </label>
      {auto && <div className="mmd-hint">{tr('Дата автооперации меняется в полной форме: от неё зависит расписание.')}</div>}

      {!transfer && (
        <label className="mmd-field"><span>{tr('Категория')}</span>
          <select className="mmd-select" value={f.categoryId} onChange={e => set('categoryId', e.target.value)}>
            {cats.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
      )}

      <label className="mmd-field"><span>{transfer ? tr('Со счёта') : tr('Счёт')}</span>
        <select className="mmd-select" value={f.accountId} onChange={e => set('accountId', e.target.value)}>
          {sameCurrency(t.accountId).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      {transfer && (
        <label className="mmd-field"><span>{tr('На счёт')}</span>
          <select className="mmd-select" value={f.toAccountId} onChange={e => set('toAccountId', e.target.value)}>
            {sameCurrency(t.toAccountId).filter(a => a.id !== f.accountId).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
      )}

      <label className="mmd-field"><span>{tr('Заметки')}</span>
        <input className="mmd-input" value={f.note} onChange={e => set('note', e.target.value)} />
      </label>
      <label className="mmd-field"><span>{tr('Детали')}</span>
        <textarea className="mmd-textarea" value={f.detail} onChange={e => set('detail', e.target.value)} />
      </label>

      <div className="mmd-actions">
        <button className="mmd-primary" disabled={!dirty || !amountOk} onClick={save}>{tr('Сохранить')}</button>
        {dirty && <button className="mmd-ghost" onClick={() => setF(initial)}>{tr('Отменить')}</button>}
      </div>
      <div className="mmd-actions">
        <button className="mmd-ghost" onClick={() => onOpenForm(t)}><MaterialIcons name="open-in-new" size={15} color={colors.textSecondary} />{tr('Полная форма')}</button>
        <button className="mmd-ghost" onClick={() => onCopy(t)}><MaterialIcons name="content-copy" size={15} color={colors.textSecondary} />{tr('Копировать')}</button>
        <button className="mmd-ghost mmd-danger" onClick={onDelete}><MaterialIcons name="delete-outline" size={15} color={colors.expense} />{tr('Удалить')}</button>
      </div>
    </div>
  );
}

function BulkPanel({ items, sum, onDelete, onClear }: { items: Transaction[]; sum: number; onDelete: () => void; onClear: () => void }) {
  const colors = useColors();
  const accounts = useAccountsStore(s => s.accounts);
  const settings = useSettingsStore(s => s.settings);
  const types = new Set(items.map(t => t.type));
  const oneType = types.size === 1 ? [...types][0] : null;
  const nonTransfer = items.filter(t => t.type !== 'transfer');
  const cats: { id: string; label: string }[] = oneType === 'expense' || oneType === 'income' ? categoryOptions(oneType) : [];
  const accCurrency = (id?: string) => accounts.find(a => a.id === id)?.currency || settings.currency;
  const [note, setNote] = useState('');

  const setCategory = (categoryId: string) => {
    if (!categoryId) return;
    useTransactionsStore.getState().bulkUpdate(items.map(t => ({ id: t.id, data: { categoryId } })));
  };
  const setAccount = (accountId: string) => {
    if (!accountId) return;
    const cur = accCurrency(accountId);
    const movable = nonTransfer.filter(t => accCurrency(t.accountId) === cur);
    if (movable.length) useTransactionsStore.getState().bulkUpdate(movable.map(t => ({ id: t.id, data: { accountId } })));
    const skipped = items.length - movable.length;
    if (skipped > 0) setNote(tr('Не перенесено: {v0} — переводы и операции в другой валюте.', { v0: skipped }));
    else setNote('');
  };

  return (
    <div>
      <h3>{tr('Выбрано: {v0}', { v0: items.length })}</h3>
      <div className="mmd-hint">{tr('Сумма')}: <b style={{ color: sum >= 0 ? colors.income : colors.expense }}>{(sum > 0 ? '+' : sum < 0 ? '−' : '') + formatAmount(Math.abs(sum), settings)}</b></div>

      <label className="mmd-field"><span>{tr('Сменить категорию')}</span>
        <select className="mmd-select" value="" disabled={!cats.length} onChange={e => setCategory(e.target.value)}>
          <option value="">{cats.length ? tr('Выберите…') : tr('Только для операций одного типа')}</option>
          {cats.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      <label className="mmd-field"><span>{tr('Перенести на счёт')}</span>
        <select className="mmd-select" value="" disabled={!nonTransfer.length} onChange={e => setAccount(e.target.value)}>
          <option value="">{tr('Выберите…')}</option>
          {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      {!!note && <div className="mmd-hint">{note}</div>}

      <div className="mmd-actions">
        <button className="mmd-ghost mmd-danger" onClick={onDelete}><MaterialIcons name="delete-outline" size={15} color={colors.expense} />{tr('Удалить выбранные ({v0})', { v0: items.length })}</button>
        <button className="mmd-ghost" onClick={onClear}>{tr('Снять выбор')}</button>
      </div>
      <div className="mmd-hint">{tr('Изменения можно отменить: Ctrl+Z.')}</div>
    </div>
  );
}
