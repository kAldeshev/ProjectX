import React, { useEffect, useMemo, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { padBottom } from '../utils/insets';
import { View, ScrollView, TouchableOpacity, StyleSheet, Modal, FlatList } from 'react-native';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import Svg, { Path, G, Text as SvgText, Rect } from 'react-native-svg';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { fontSize, spacing, radius, type as T, shadow } from '../theme';
import { sheetWidth } from '../theme/layout';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { formatAmount, formatAmountShort } from '../utils/formatters';
import { withSymbol } from '../utils/currency';
import { formatMonthYearShort, monthLabel, addMonths, subMonths } from '../utils/dateUtils';
import { monthTransactions, txDate } from '../utils/txIndex';
import { MonthYearPicker } from '../components/MonthYearPicker';
import { startOfDay, endOfDay } from 'date-fns';
import { DatePicker } from '../components/DatePicker';
import { mandatoryCategoryIds, isMandatoryTx } from '../utils/planning';
import { getCategoryById, topCategoryId, inCategory } from '../data/categories';
import { TransactionType, Transaction, RootStackParamList } from '../types';
import { useNavigation } from '@react-navigation/native';
import { useTourTarget } from '../components/Tour';
import { MonthAnalyticsCard } from '../components/MonthAnalyticsCard';
import { SubscriptionsCard } from '../components/SubscriptionsCard';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { tr, localeTag } from '../i18n';
import { signedAmount } from '../utils/amounts';

type Period = 'weekly' | 'monthly' | 'yearly' | 'period';

const PERIOD_LABELS: Record<Period, string> = {
  weekly: 'Неделя',
  monthly: 'Месяц',
  yearly: 'Год',
  period: 'Период',
};

function polarToCartesian(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/** One slice of a ring (no hole to paint over), so a slice can move out on its own. */
function ringSlice(cx: number, cy: number, outer: number, inner: number, startDeg: number, endDeg: number): string {
  if (endDeg - startDeg >= 359.9) {
    const o1 = polarToCartesian(cx, cy, outer, 0), o2 = polarToCartesian(cx, cy, outer, 180);
    const i1 = polarToCartesian(cx, cy, inner, 0), i2 = polarToCartesian(cx, cy, inner, 180);
    return `M ${o1.x} ${o1.y} A ${outer} ${outer} 0 1 1 ${o2.x} ${o2.y} A ${outer} ${outer} 0 1 1 ${o1.x} ${o1.y} Z ` +
      `M ${i1.x} ${i1.y} A ${inner} ${inner} 0 1 0 ${i2.x} ${i2.y} A ${inner} ${inner} 0 1 0 ${i1.x} ${i1.y} Z`;
  }
  const large = endDeg - startDeg > 180 ? 1 : 0;
  const a1 = polarToCartesian(cx, cy, outer, startDeg), a2 = polarToCartesian(cx, cy, outer, endDeg);
  const b1 = polarToCartesian(cx, cy, inner, endDeg), b2 = polarToCartesian(cx, cy, inner, startDeg);
  return `M ${a1.x} ${a1.y} A ${outer} ${outer} 0 ${large} 1 ${a2.x} ${a2.y} L ${b1.x} ${b1.y} A ${inner} ${inner} 0 ${large} 0 ${b2.x} ${b2.y} Z`;
}

const shortDay = (d: Date) => d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' });

function getWeekBounds(date: Date, startOfWeek: number): { start: Date; end: Date } {
  const dow = date.getDay();
  const startOffset = startOfWeek === 1 ? (dow === 0 ? -6 : 1 - dow) : -dow;
  const start = new Date(date);
  start.setDate(start.getDate() + startOffset);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function ReportsScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [mode, setMode] = useState<TransactionType>('expense');
  const [period, setPeriod] = useState<Period>('monthly');
  const [periodModalVisible, setPeriodModalVisible] = useState(false);
  const [monthPicker, setMonthPicker] = useState(false);
  const [drillMonthPicker, setDrillMonthPicker] = useState(false);
  const [barCount, setBarCount] = useState(6);
  // «Период»: any range of days, picked in a calendar.
  const [range, setRange] = useState(() => {
    const now = new Date();
    return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999) };
  });
  const [rangeModal, setRangeModal] = useState(false);
  const [draft, setDraft] = useState(range);
  const [picking, setPicking] = useState<'start' | 'end' | null>(null);
  const [layer, setLayer] = useState<'all' | 'mandatory' | 'variable'>('all');
  // How spending is broken down: by top categories (subcategories added into them), by
  // subcategories, or by categories with their subcategories listed under each.
  const [catView, setCatView] = useState<'parent' | 'sub' | 'both'>('parent');
  // The category picked on the ring or in the list: its slice moves out; a second tap opens its operations.
  const [selId, setSelId] = useState<string | null>(null);
  useEffect(() => setSelId(null), [mode, period, currentDate, layer]);
  const [trendMonths, setTrendMonths] = useState(6);
  // The operations behind a tapped chart part. «month» fixes them to one month (bars by month);
  // otherwise they follow the period chosen at the top, which can be changed with the sheet open.
  const [drill, setDrill] = useState<{ name: string; color: string; filter: (t: Transaction) => boolean; month?: Date } | null>(null);

  const transactions = useTransactionsStore(s => s.transactions);
  const budgets = useBudgetsStore(s => s.budgets);
  const settings = useSettingsStore(s => s.settings);

  const navigate = (dir: 1 | -1) => {
    setCurrentDate(d => {
      if (period === 'monthly') return dir === 1 ? addMonths(d, 1) : subMonths(d, 1);
      if (period === 'yearly') {
        const n = new Date(d);
        n.setFullYear(n.getFullYear() + dir);
        return n;
      }
      if (period === 'weekly') {
        const n = new Date(d);
        n.setDate(n.getDate() + dir * 7);
        return n;
      }
      return dir === 1 ? addMonths(d, 1) : subMonths(d, 1);
    });
    if (period === 'period') {
      // The same number of days, earlier or later.
      setRange(r => {
        const len = Math.round((startOfDay(r.end).getTime() - startOfDay(r.start).getTime()) / 86400000) + 1;
        const start = new Date(r.start); start.setDate(start.getDate() + dir * len);
        const end = new Date(r.end); end.setDate(end.getDate() + dir * len);
        return { start, end };
      });
    }
  };

  const openTitle = () => {
    if (period === 'period') { setDraft(range); setRangeModal(true); } else setMonthPicker(true);
  };

  const periodTitle = useMemo(() => {
    if (period === 'monthly') return formatMonthYearShort(currentDate);
    if (period === 'yearly') return currentDate.getFullYear().toString();
    if (period === 'period') return `${shortDay(range.start)} – ${shortDay(range.end)}`;
    if (period === 'weekly') {
      const { start, end } = getWeekBounds(currentDate, settings.startOfWeek);
      const fmt = (d: Date) => d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' });
      return `${fmt(start)} – ${fmt(end)}`;
    }
    return formatMonthYearShort(currentDate);
  }, [period, currentDate, settings.startOfWeek, range]);

  const periodTransactions = useMemo(() => {
    if (period === 'monthly') {
      return monthTransactions(transactions, currentDate);
    }
    if (period === 'yearly') {
      return transactions.filter(t => txDate(t).getFullYear() === currentDate.getFullYear());
    }
    if (period === 'weekly') {
      const { start, end } = getWeekBounds(currentDate, settings.startOfWeek);
      return transactions.filter(t => { const d = txDate(t); return d >= start && d <= end; });
    }
    const s = startOfDay(range.start), e = endOfDay(range.end);
    return transactions.filter(t => { const d = txDate(t); return d >= s && d <= e; });
  }, [transactions, currentDate, period, settings.startOfWeek, range]);

  // The period's first and last day, and how many of its days have passed.
  const bounds = useMemo(() => {
    if (period === 'monthly') return { start: new Date(currentDate.getFullYear(), currentDate.getMonth(), 1), end: new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0) };
    if (period === 'yearly') return { start: new Date(currentDate.getFullYear(), 0, 1), end: new Date(currentDate.getFullYear(), 11, 31) };
    if (period === 'weekly') return getWeekBounds(currentDate, settings.startOfWeek);
    return range;
  }, [period, currentDate, settings.startOfWeek, range]);
  const daysPassed = useMemo(() => {
    const s = startOfDay(bounds.start).getTime();
    const e = Math.min(startOfDay(bounds.end).getTime(), startOfDay(new Date()).getTime());
    return Math.max(1, Math.round((e - s) / 86400000) + 1);
  }, [bounds]);

  const cats = useCategoriesStore(s => s.customCategories);
  const mandatoryIds = useMemo(() => mandatoryCategoryIds(), [cats]);
  const drillTxs = useMemo(() => !drill ? [] : (drill.month
    ? monthTransactions(transactions, drill.month)
    : periodTransactions).filter(drill.filter).sort((a, b) => b.date.localeCompare(a.date)), [drill, transactions, periodTransactions]);
  const hasMandatory = mandatoryIds.size > 0;
  // The «layer»: all spending, only mandatory payments, or only everyday spending.
  const relevantTx = useMemo(() => periodTransactions.filter(t => t.type === mode && (
    mode !== 'expense' || layer === 'all' || (layer === 'mandatory' ? isMandatoryTx(t, mandatoryIds) : !isMandatoryTx(t, mandatoryIds))
  )), [periodTransactions, mode, layer, mandatoryIds]);
  const total = relevantTx.reduce((s, t) => s + signedAmount(t), 0);
  const incomeTotal = periodTransactions.filter(t => t.type === 'income').reduce((s, t) => s + signedAmount(t), 0);
  const expenseTotal = periodTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + signedAmount(t), 0);

  // Sums per category as entered, then folded into the top categories; subcategories listed under their parent.
  const { leafData, parentData, childrenOf } = useMemo(() => {
    const byLeaf = new Map<string, number>();
    for (const t of relevantTx) byLeaf.set(t.categoryId, (byLeaf.get(t.categoryId) ?? 0) + signedAmount(t));
    const byTop = new Map<string, number>();
    for (const [id, amount] of byLeaf) { const top = topCategoryId(id); byTop.set(top, (byTop.get(top) ?? 0) + amount); }
    const rows = (m: Map<string, number>) => Array.from(m, ([id, amount]) => ({ id, amount, cat: getCategoryById(id) }))
      // A category whose refunds outweigh its purchases in the period has nothing to chart.
      .filter(d => d.cat && d.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    const leaves = rows(byLeaf);
    const children = new Map<string, typeof leaves>();
    for (const d of leaves) if (d.cat?.parentId) children.set(d.cat.parentId, [...(children.get(d.cat.parentId) ?? []), d]);
    return { leafData: leaves, parentData: rows(byTop), childrenOf: children };
  }, [relevantTx, cats]);
  const pctOf = (amount: number) => total > 0 ? Math.round((amount / total) * 100) : 0;
  const catData = catView === 'sub' ? leafData : parentData;
  const hasSubs = leafData.some(d => d.cat?.parentId);

  const barMonths = useMemo(() => {
    const result = [];
    for (let i = barCount - 1; i >= 0; i--) {
      const d = subMonths(currentDate, i);
      const mt = monthTransactions(transactions, d);
      result.push({
        label: monthLabel(d),
        income: mt.filter(t => t.type === 'income').reduce((s, t) => s + signedAmount(t), 0),
        expense: mt.filter(t => t.type === 'expense').reduce((s, t) => s + signedAmount(t), 0),
      });
    }
    return result;
  }, [transactions, currentDate, barCount]);

  const barMax = Math.max(...barMonths.flatMap(m => [m.income, m.expense]), 1);

  // Average spending per day, month by month (the current month counts the days so far).
  const dailyTrend = useMemo(() => {
    const today = new Date();
    const out = [];
    for (let i = trendMonths - 1; i >= 0; i--) {
      const d = subMonths(today, i);
      const days = i === 0 ? today.getDate() : new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      const spent = monthTransactions(transactions, d)
        .filter(t => t.type === 'expense'
          && (layer === 'all' || (layer === 'mandatory' ? isMandatoryTx(t, mandatoryIds) : !isMandatoryTx(t, mandatoryIds))))
        .reduce((s, t) => s + signedAmount(t), 0);
      out.push({ label: monthLabel(d).replace('.', ''), value: Math.max(0, spent / days) });
    }
    return out;
  }, [transactions, trendMonths, layer, mandatoryIds]);
  const dailyMax = Math.max(...dailyTrend.map(m => m.value), 1);

  const cx = 140, cy = 140, r = 110;
  const POP = 9;   // how far the picked slice moves out
  let currentDeg = 0;
  const slices = catData.map(d => {
    const pct = total > 0 ? d.amount / total : 0;
    const sweep = pct * 360;
    const start = currentDeg;
    const end = currentDeg + sweep;
    currentDeg = end;
    return { ...d, start, end, pct };
  });
  const labelSlices = slices.filter(s => s.pct > 0.07);

  // Every chart opens the operations behind the part that was tapped.
  const layerOk = (t: Transaction, l = layer) => l === 'all' || (l === 'mandatory' ? isMandatoryTx(t, mandatoryIds) : !isMandatoryTx(t, mandatoryIds));
  // A top category takes in its subcategories, except where one subcategory is opened on its own.
  const openCategory = (id: string, exact = catView === 'sub') => {
    const cat = getCategoryById(id);
    const m = mode, l = layer;
    const inIt = (t: Transaction) => exact ? t.categoryId === id : inCategory(t, id);
    setDrill({ name: cat?.name ?? '—', color: cat?.color ?? colors.textTertiary, filter: t => t.type === m && inIt(t) && (m !== 'expense' || layerOk(t, l)) });
  };
  const pick = (id: string) => { if (id === selId) openCategory(id); else setSelId(id); };
  const sel = slices.find(s => s.id === selId);
  const openMonth = (name: string, color: string, month: Date, type: TransactionType, extra: (t: Transaction) => boolean = () => true) =>
    setDrill({ name, color, month, filter: t => t.type === type && extra(t) });
  const monthName = (d: Date) => d.toLocaleString(localeTag(), { month: 'long', year: 'numeric' });
  const periodRef = useTourTarget('rep-period');
  const modeRef = useTourTarget('rep-mode');
  const chartRef = useTourTarget('rep-chart');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      <View style={styles.header} ref={periodRef} collapsable={false}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Предыдущий период')} hitSlop={8} onPress={() => navigate(-1)} style={styles.arrow}>
          <MaterialIcons name="chevron-left" size={28} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity onPress={openTitle} style={styles.titleBtn} accessibilityRole="button">
          <Text style={styles.monthTitle} numberOfLines={1}>{periodTitle}</Text>
          <MaterialIcons name={period === 'period' ? 'date-range' : 'arrow-drop-down'} size={18} color={colors.textSecondary} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Следующий период')} hitSlop={8} onPress={() => navigate(1)} style={styles.arrow}>
          <MaterialIcons name="chevron-right" size={28} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.periodSelector} onPress={() => setPeriodModalVisible(true)}>
          <Text style={styles.periodText}>{tr(PERIOD_LABELS[period])}</Text>
          <MaterialIcons name="arrow-drop-down" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => navigation.navigate('AskAI')} style={styles.arrow} accessibilityLabel={tr('Спросить ИИ о финансах')}>
          <MaterialIcons name="auto-awesome" size={24} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.modeTabs} ref={modeRef} collapsable={false}>
        {(['expense', 'income'] as TransactionType[]).map(m => (
          <TouchableOpacity key={m} style={[styles.modeTab, mode === m && styles.modeTabActive]} onPress={() => setMode(m)}>
            <Text style={[styles.modeTabText, mode === m && styles.modeTabTextActive]}>
              {m === 'expense' ? tr('Расход') : tr('Доход')}
            </Text>
            <Text style={[styles.modeTabAmt, { color: m === 'expense' ? colors.expense : colors.income }]}>
              {formatAmount(m === 'expense' ? expenseTotal : incomeTotal, settings)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {mode === 'expense' && hasMandatory && (
        <View style={styles.layerRow}>
          {(['all', 'mandatory', 'variable'] as const).map(l => (
            <TouchableOpacity key={l} style={[styles.layerChip, layer === l && styles.layerChipActive]} onPress={() => setLayer(l)}>
              <Text style={[styles.layerText, layer === l && styles.layerTextActive]}>
                {l === 'all' ? tr('Все') : l === 'mandatory' ? tr('Обязательные') : tr('Необязательные')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        {total === 0 ? (
          <View style={styles.emptyChart}>
            <MaterialIcons name="pie-chart" size={56} color={colors.textTertiary} />
            <Text style={styles.emptyText}>{tr('Нет данных')}</Text>
          </View>
        ) : (
          <>
            {hasSubs && (
              <View style={[styles.layerRow, { paddingTop: spacing.sm, flexWrap: 'wrap' }]}>
                {(['parent', 'sub', 'both'] as const).map(v => (
                  <TouchableOpacity key={v} style={[styles.layerChip, catView === v && styles.layerChipActive]} onPress={() => { setCatView(v); setSelId(null); }}>
                    <Text style={[styles.layerText, catView === v && styles.layerTextActive]}>
                      {v === 'parent' ? tr('Категории') : v === 'sub' ? tr('Подкатегории') : tr('С подкатегориями')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <View style={styles.pieWrap} ref={chartRef} collapsable={false}>
              <Svg width={280} height={280}>
                {slices.map((s, i) => {
                  const picked = s.id === selId;
                  const off = picked && s.pct < 0.999 ? polarToCartesian(0, 0, POP, s.start + (s.end - s.start) / 2) : { x: 0, y: 0 };
                  return (
                    <Path key={i} d={ringSlice(cx + off.x, cy + off.y, r, 68, s.start, s.end)} fill={s.cat?.color ?? colors.textTertiary}
                      fillRule="evenodd" opacity={selId && !picked ? 0.45 : 1} onPress={() => pick(s.id)} />
                  );
                })}
                {labelSlices.map((s, i) => {
                  const midDeg = s.start + (s.end - s.start) / 2;
                  const pos = polarToCartesian(cx, cy, r + 14 + (s.id === selId ? POP : 0), midDeg);
                  return (
                    <SvgText key={i} x={pos.x} y={pos.y} fontSize={9} fill={colors.text} textAnchor="middle" alignmentBaseline="middle">
                      {Math.round(s.pct * 100)}%
                    </SvgText>
                  );
                })}
              </Svg>
              {sel ? (
                <View style={styles.pieCenter} pointerEvents="none">
                  <Text style={styles.pieSelName} numberOfLines={1}>{sel.cat?.name ?? '—'}</Text>
                  <Text style={[styles.pieSelAmount, { color: mode === 'expense' ? colors.expense : colors.income }]} numberOfLines={1}>{formatAmount(sel.amount, settings)}</Text>
                  <Text style={styles.pieSelPct}>{tr('{v0}% · нажмите ещё раз', { v0: Math.round(sel.pct * 100) })}</Text>
                </View>
              ) : (
                <Text style={styles.pieTotal}>{formatAmount(total, settings)}</Text>
              )}
            </View>

            <View style={styles.catList}>
              {catData.map((d) => {
                const pct = pctOf(d.amount);
                const parent = catView === 'sub' && d.cat?.parentId ? getCategoryById(d.cat.parentId) : undefined;
                // «С подкатегориями»: the subcategories under their category, and what went to the category itself.
                const children = catView === 'both' ? childrenOf.get(d.id) ?? [] : [];
                const own = children.length ? leafData.find(x => x.id === d.id) : undefined;
                const subRows = [...children.map(c => ({ ...c, key: c.id, label: c.cat?.name ?? '—' })),
                  ...(own ? [{ ...own, key: `${own.id}:own`, label: tr('Без подкатегории') }] : [])];
                return (
                  <React.Fragment key={d.id}>
                    <TouchableOpacity
                      style={[styles.catRow, d.id === selId && { backgroundColor: colors.primaryBg }]}
                      onPress={() => pick(d.id)}
                    >
                      <View style={[styles.catColorBadge, { backgroundColor: d.cat?.color ?? colors.textTertiary }]}>
                        <Text style={styles.catPctText}>{pct}%</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.catName, children.length > 0 && { fontWeight: '600' }]}>{d.cat?.name ?? '—'}</Text>
                        {parent ? <Text style={styles.catParent} numberOfLines={1}>{parent.name}</Text> : null}
                      </View>
                      <Text style={[styles.catAmount, { color: mode === 'expense' ? colors.expense : colors.income }]}>
                        {formatAmount(d.amount, settings)}
                      </Text>
                      <MaterialIcons name="chevron-right" size={16} color={colors.textTertiary} />
                    </TouchableOpacity>
                    {subRows.map(c => (
                      <TouchableOpacity key={c.key} style={[styles.catRow, styles.subRow]} onPress={() => openCategory(c.id, true)}>
                        <View style={[styles.subDot, { backgroundColor: c.cat?.color ?? colors.textTertiary }]} />
                        <Text style={styles.subName} numberOfLines={1}>{c.label}</Text>
                        <Text style={styles.subPct}>{pctOf(c.amount)}%</Text>
                        <Text style={[styles.subAmount, { color: mode === 'expense' ? colors.expense : colors.income }]}>
                          {formatAmount(c.amount, settings)}
                        </Text>
                        <MaterialIcons name="chevron-right" size={16} color={colors.textTertiary} />
                      </TouchableOpacity>
                    ))}
                  </React.Fragment>
                );
              })}
            </View>
          </>
        )}

        {mode === 'expense' && period === 'monthly' && (
          <MonthAnalyticsCard month={currentDate} transactions={transactions} budgets={budgets} settings={settings}
            onOpen={m => setDrill({ name: m ? tr('Обязательные') : tr('Повседневные'), color: m ? colors.warning : colors.primary,
              filter: t => t.type === 'expense' && isMandatoryTx(t, mandatoryIds) === m })} />
        )}
        {mode === 'expense' && period === 'monthly' && <SubscriptionsCard transactions={transactions} settings={settings} />}

        {mode === 'expense' && (
          <View style={styles.barSection}>
            <Text style={styles.barTitle}>{tr('Средние траты в день')}</Text>
            <Text style={styles.bigValue}>{formatAmount(total / daysPassed, settings)}</Text>
            <Text style={styles.cardHint}>
              {tr('за {days} дн. выбранного периода', { days: daysPassed })}
              {hasMandatory && layer === 'all' ? ` · ${tr('без обязательных')}: ${formatAmount(relevantTx.filter(t => !isMandatoryTx(t, mandatoryIds)).reduce((s, t) => s + signedAmount(t), 0) / daysPassed, settings)}` : ''}
            </Text>
            <View style={styles.chipsRow}>
              {[3, 6, 12].map(n => (
                <TouchableOpacity key={n} style={[styles.layerChip, trendMonths === n && styles.layerChipActive]} onPress={() => setTrendMonths(n)}>
                  <Text style={[styles.layerText, trendMonths === n && styles.layerTextActive]}>{tr('{n} мес.', { n })}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Svg width={320} height={150} style={{ alignSelf: 'center' }}>
              {dailyTrend.map((m, i) => {
                const colW = 320 / dailyTrend.length, barW = Math.min(22, colW * 0.55), maxH = 100, x = i * colW + colW / 2;
                const h = (m.value / dailyMax) * maxH;
                const d = subMonths(new Date(), dailyTrend.length - 1 - i);
                return (
                  <G key={i} onPress={() => { const l = layer; openMonth(tr('Расход'), colors.expense, d, 'expense', t => layerOk(t, l)); }}>
                    <Rect x={i * colW} y={0} width={colW} height={140} fill="transparent" />
                    <Rect x={x - barW / 2} y={115 - h} width={barW} height={Math.max(h, 2)} rx={3} fill={colors.expense} opacity={i === dailyTrend.length - 1 ? 1 : 0.6} />
                    {dailyTrend.length <= 6 && <SvgText x={x} y={110 - h} fontSize={8} fill={colors.textSecondary} textAnchor="middle">{Math.round(m.value).toLocaleString(localeTag())}</SvgText>}
                    <SvgText x={x} y={134} fontSize={9} fill={colors.textSecondary} textAnchor="middle">{m.label}</SvgText>
                  </G>
                );
              })}
            </Svg>
          </View>
        )}

        {mode === 'income' && incomeTotal > 0 && (
          <View style={styles.barSection}>
            <Text style={styles.barTitle}>{tr('Доля дохода')}</Text>
            <View style={styles.shareBar}>
              <TouchableOpacity style={{ flex: Math.min(expenseTotal, incomeTotal), backgroundColor: colors.expense }}
                onPress={() => setDrill({ name: tr('Расход'), color: colors.expense, filter: t => t.type === 'expense' })} />
              <TouchableOpacity style={{ flex: Math.max(0, incomeTotal - expenseTotal), backgroundColor: colors.income }}
                onPress={() => setDrill({ name: tr('Доход'), color: colors.income, filter: t => t.type === 'income' })} />
            </View>
            <View style={styles.shareRow}>
              <Text style={styles.cardHint}>{tr('Потрачено')}: <Text style={{ color: colors.expense, fontWeight: '700' }}>{Math.round((expenseTotal / incomeTotal) * 100)}%</Text></Text>
              <Text style={styles.cardHint}>
                {incomeTotal >= expenseTotal ? tr('Осталось') : tr('Перерасход')}: <Text style={{ color: incomeTotal >= expenseTotal ? colors.income : colors.expense, fontWeight: '700' }}>
                  {formatAmount(Math.abs(incomeTotal - expenseTotal), settings)} ({Math.round((Math.abs(incomeTotal - expenseTotal) / incomeTotal) * 100)}%)
                </Text>
              </Text>
            </View>
          </View>
        )}

        <View style={styles.barSection}>
          <Text style={styles.barTitle}>{tr('Динамика')}</Text>
          <View style={styles.chipsRow}>
            {[3, 6, 12].map(n => (
              <TouchableOpacity key={n} style={[styles.layerChip, barCount === n && styles.layerChipActive]} onPress={() => setBarCount(n)}>
                <Text style={[styles.layerText, barCount === n && styles.layerTextActive]}>{tr('{n} мес.', { n })}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Svg width={320} height={160} style={{ alignSelf: 'center' }}>
            {barMonths.map((m, i) => {
              const colW = 320 / barMonths.length, barW = Math.min(10, colW * 0.36), maxH = 110, x = i * colW + colW / 2;
              const incH = barMax > 0 ? (m.income / barMax) * maxH : 0;
              const expH = barMax > 0 ? (m.expense / barMax) * maxH : 0;
              const d = subMonths(currentDate, barMonths.length - 1 - i);
              return (
                <G key={i}>
                  <Rect x={x - colW / 2} y={0} width={colW / 2} height={150} fill="transparent"
                    onPress={() => openMonth(tr('Доход'), colors.income, d, 'income')} />
                  <Rect x={x} y={0} width={colW / 2} height={150} fill="transparent"
                    onPress={() => openMonth(tr('Расход'), colors.expense, d, 'expense')} />
                  <Rect x={x - barW - 2} y={130 - incH} width={barW} height={Math.max(incH, 2)} rx={3} fill={colors.income} opacity={0.85}
                    onPress={() => openMonth(tr('Доход'), colors.income, d, 'income')} />
                  <Rect x={x + 2} y={130 - expH} width={barW} height={Math.max(expH, 2)} rx={3} fill={colors.expense} opacity={0.85}
                    onPress={() => openMonth(tr('Расход'), colors.expense, d, 'expense')} />
                  <SvgText x={x} y={148} fontSize={9} fill={colors.textSecondary} textAnchor="middle">{m.label}</SvgText>
                </G>
              );
            })}
          </Svg>
          <View style={styles.barLegend}>
            <View style={styles.barLegendItem}>
              <View style={[styles.barLegendDot, { backgroundColor: colors.income }]} />
              <Text style={styles.barLegendText}>{tr('Доход')}</Text>
            </View>
            <View style={styles.barLegendItem}>
              <View style={[styles.barLegendDot, { backgroundColor: colors.expense }]} />
              <Text style={styles.barLegendText}>{tr('Расход')}</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      <Modal visible={drill !== null} transparent animationType="slide" onRequestClose={() => setDrill(null)}>
        <TouchableOpacity style={styles.catModalOverlay} onPress={() => setDrill(null)} activeOpacity={1}>
            {/* Right above the sheet: the period can be changed without closing the list. */}
            <View style={[styles.drillPeriod, sheetWidth]} onStartShouldSetResponder={() => true}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Предыдущий период')} hitSlop={8} onPress={() => drill?.month ? setDrill({ ...drill, month: subMonths(drill.month, 1) }) : navigate(-1)}>
                <MaterialIcons name="chevron-left" size={32} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.titleBtn} onPress={() => drill?.month ? setDrillMonthPicker(true) : openTitle()}>
                <Text style={styles.drillTitle}>{drill?.month ? formatMonthYearShort(drill.month) : periodTitle}</Text>
                <MaterialIcons name="arrow-drop-down" size={22} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Следующий период')} hitSlop={8} onPress={() => drill?.month ? setDrill({ ...drill, month: addMonths(drill.month, 1) }) : navigate(1)}>
                <MaterialIcons name="chevron-right" size={32} color="#fff" />
              </TouchableOpacity>
              {!drill?.month && (
                <TouchableOpacity style={styles.drillChip} onPress={() => setPeriodModalVisible(true)}>
                  <Text style={styles.drillChipText}>{tr(PERIOD_LABELS[period])}</Text>
                  <MaterialIcons name="arrow-drop-down" size={22} color="#fff" />
                </TouchableOpacity>
              )}
            </View>
          <View style={[styles.catModal, padBottom(styles.catModal, insets.bottom)]} onStartShouldSetResponder={() => true}>
            <View style={styles.catModalHeader}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: drill?.color }} />
              <Text style={styles.catModalTitle}>{drill?.name}</Text>
              <Text style={[styles.catModalAmt, { color: drill?.color }]}>
                {formatAmount(drillTxs.reduce((s, t) => s + signedAmount(t), 0), settings)}
              </Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Закрыть')} hitSlop={8} onPress={() => setDrill(null)}>
                <MaterialIcons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={drillTxs}
              ListEmptyComponent={<Text style={[styles.catTxDate, { textAlign: 'center', padding: spacing.lg }]}>{tr('Нет операций')}</Text>}
              keyExtractor={item => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.catTxRow}
                  onPress={() => { setDrill(null); navigation.navigate('EditTransaction', { transactionId: item.id }); }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.catTxNote} numberOfLines={1}>{item.note || getCategoryById(item.categoryId)?.name || '—'}</Text>
                    <Text style={styles.catTxDate}>{new Date(item.date).toLocaleDateString(localeTag(), { day: '2-digit', month: 'short' })}</Text>
                  </View>
                  <Text style={[styles.catTxAmt, { color: item.type === 'expense' && !item.isRefund ? colors.expense : colors.income }]}>
                    {item.isRefund ? '+' : ''}{formatAmount(item.amount, withSymbol(settings, item.currency))}
                  </Text>
                </TouchableOpacity>
              )}
              ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border }} />}
              contentContainerStyle={{ paddingBottom: 24 }}
            />
          </View>
        </TouchableOpacity>
      </Modal>

      <MonthYearPicker visible={drillMonthPicker} value={drill?.month ?? currentDate} onClose={() => setDrillMonthPicker(false)}
        onSelect={d => drill && setDrill({ ...drill, month: d })} />
      <MonthYearPicker visible={monthPicker} value={currentDate} yearOnly={period === 'yearly'} onClose={() => setMonthPicker(false)} onSelect={setCurrentDate} />

      <Modal visible={rangeModal} transparent animationType="fade" onRequestClose={() => setRangeModal(false)}>
        <TouchableOpacity style={styles.overlay} onPress={() => setRangeModal(false)} activeOpacity={1}>
          <View style={styles.rangeBox} onStartShouldSetResponder={() => true}>
            <Text style={styles.rangeTitle}>{tr('Период')}</Text>
            {(['start', 'end'] as const).map(k => (
              <TouchableOpacity key={k} style={styles.rangeRow} onPress={() => setPicking(k)}>
                <Text style={styles.rangeLabel}>{k === 'start' ? tr('С') : tr('По')}</Text>
                <Text style={styles.rangeValue}>{draft[k].toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' })}</Text>
                <MaterialIcons name="event" size={20} color={colors.primary} />
              </TouchableOpacity>
            ))}
            <View style={styles.rangePresets}>
              {[7, 30, 90].map(n => (
                <TouchableOpacity key={n} style={styles.layerChip} onPress={() => {
                  const end = new Date(); const start = new Date(); start.setDate(end.getDate() - n + 1);
                  setDraft({ start, end });
                }}>
                  <Text style={styles.layerText}>{tr('{n} дн.', { n })}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={styles.rangeApply} onPress={() => {
              const s = draft.start <= draft.end ? draft : { start: draft.end, end: draft.start };
              setRange(s); setPeriod('period'); setRangeModal(false);
            }}>
              <Text style={styles.rangeApplyText}>{tr('Применить')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
        {picking && (
          <DatePicker value={draft[picking]} onClose={d => { const k = picking; setPicking(null); if (d) setDraft(r => ({ ...r, [k]: d })); }} />
        )}
      </Modal>

      <Modal visible={periodModalVisible} transparent animationType="fade" onRequestClose={() => setPeriodModalVisible(false)}>
        <TouchableOpacity style={styles.overlay} onPress={() => setPeriodModalVisible(false)} activeOpacity={1}>
          <View style={styles.periodMenu}>
            {(Object.keys(PERIOD_LABELS) as Period[]).map(p => (
              <TouchableOpacity
                key={p}
                style={[styles.periodOption, period === p && styles.periodOptionActive]}
                onPress={() => { setPeriod(p); setPeriodModalVisible(false); if (p === 'period') { setDraft(range); setRangeModal(true); } }}
              >
                <Text style={[styles.periodOptionText, period === p && styles.periodOptionTextActive]}>{tr(PERIOD_LABELS[p])}</Text>
                {period === p && <MaterialIcons name="check" size={16} color={colors.primary} />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs },
  arrow: { padding: spacing.sm, paddingLeft: spacing.md },
  monthTitle: { ...T.subhead, color: colors.text, fontWeight: '600', flexShrink: 1 },
  titleBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  periodSelector: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  periodText: { ...T.subhead, color: colors.primary, fontWeight: '500' },
  layerRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  chipsRow: { flexDirection: 'row', gap: spacing.sm, marginVertical: spacing.sm },
  layerChip: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  layerChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  layerText: { ...T.footnote, color: colors.textSecondary },
  layerTextActive: { color: colors.white, fontWeight: '600' },
  bigValue: { ...T.title2, color: colors.text, marginTop: spacing.xs },
  cardHint: { ...T.footnote, color: colors.textSecondary },
  shareBar: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.border, marginVertical: spacing.sm },
  shareRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm },
  rangeBox: { width: '90%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg },
  rangeTitle: { ...T.headline, color: colors.text, marginBottom: spacing.md },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rangeLabel: { ...T.subhead, color: colors.textSecondary, width: 28 },
  rangeValue: { ...T.body, color: colors.text, flex: 1 },
  rangePresets: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  rangeApply: { marginTop: spacing.lg, backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.sm + 2, alignItems: 'center' },
  rangeApplyText: { color: colors.white, fontWeight: '700', fontSize: 16 },
  // Segmented control: filled track, selected segment raised.
  modeTabs: { flexDirection: 'row', marginHorizontal: spacing.md, marginTop: spacing.xs, padding: 2, borderRadius: 10, backgroundColor: colors.fill },
  modeTab: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: 8 },
  modeTabActive: { backgroundColor: colors.scheme === 'light' ? colors.card : '#636366', ...shadow.sm },
  modeTabText: { ...T.footnote, color: colors.textSecondary, fontWeight: '500' },
  modeTabTextActive: { color: colors.text, fontWeight: '600' },
  modeTabAmt: { ...T.footnote, marginTop: 1, fontWeight: '600', fontVariant: ['tabular-nums'] },
  emptyChart: { alignItems: 'center', paddingTop: 80, gap: spacing.md },
  emptyText: { ...T.title3, color: colors.textSecondary },
  pieWrap: { alignItems: 'center', marginVertical: spacing.lg, position: 'relative' },
  pieCenter: { position: 'absolute', top: 0, bottom: 0, left: 80, right: 80, alignItems: 'center', justifyContent: 'center' },
  pieSelName: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center' },
  pieSelAmount: { fontSize: fontSize.lg, fontWeight: '700', textAlign: 'center' },
  pieSelPct: { fontSize: fontSize.xs, color: colors.textTertiary, textAlign: 'center' },
  pieTotal: { position: 'absolute', top: '50%', left: 0, right: 0, textAlign: 'center', fontSize: fontSize.sm, color: colors.textSecondary, transform: [{ translateY: -8 }] },
  barSection: { marginHorizontal: spacing.md, marginTop: spacing.lg, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
  barTitle: { ...T.headline, color: colors.text, marginBottom: spacing.md },
  barLegend: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xl, marginTop: spacing.sm },
  barLegendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  barLegendDot: { width: 10, height: 10, borderRadius: 5 },
  barLegendText: { fontSize: fontSize.xs, color: colors.textSecondary },
  catList: { marginHorizontal: spacing.md, paddingHorizontal: spacing.md, backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
  catRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, marginBottom: -StyleSheet.hairlineWidth },
  catColorBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginRight: spacing.sm + 4, minWidth: 44, alignItems: 'center' },
  catPctText: { ...T.caption, color: colors.white, fontWeight: '700', fontVariant: ['tabular-nums'] },
  catName: { flex: 1, ...T.body, color: colors.text },
  catParent: { ...T.footnote, color: colors.textSecondary },
  subRow: { minHeight: 40, paddingLeft: spacing.lg },
  subDot: { width: 10, height: 10, borderRadius: 5, marginRight: spacing.sm + 4 },
  subName: { flex: 1, ...T.subhead, color: colors.textSecondary },
  subPct: { ...T.footnote, color: colors.textTertiary, marginRight: spacing.sm, fontVariant: ['tabular-nums'] },
  subAmount: { ...T.subhead, fontVariant: ['tabular-nums'] },
  catAmount: { ...T.subhead, fontWeight: '600', fontVariant: ['tabular-nums'] },
  catModalOverlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  catModal: { ...sheetWidth, backgroundColor: colors.surface, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, maxHeight: '65%' },
  drillPeriod: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  drillTitle: { fontSize: fontSize.lg, fontWeight: '700', color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  drillChip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.round, borderWidth: 1.5, borderColor: '#fff' },
  drillChipText: { fontSize: fontSize.md, fontWeight: '600', color: '#fff' },
  catModalHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  catModalTitle: { flex: 1, ...T.headline, color: colors.text },
  catModalAmt: { fontSize: fontSize.md, fontWeight: '700' },
  catTxRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  catTxNote: { fontSize: fontSize.md, color: colors.text },
  catTxDate: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  catTxAmt: { fontSize: fontSize.md, fontWeight: '600' },
  overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-start', alignItems: 'flex-end', paddingTop: 80, paddingRight: spacing.md },
  periodMenu: { backgroundColor: colors.surface, borderRadius: radius.lg + 2, padding: spacing.xs, minWidth: 180, ...shadow.lg },
  periodOption: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md },
  periodOptionActive: { backgroundColor: colors.cardAlt },
  periodOptionText: { fontSize: fontSize.md, color: colors.text },
  periodOptionTextActive: { color: colors.primary, fontWeight: '600' },
});
}
