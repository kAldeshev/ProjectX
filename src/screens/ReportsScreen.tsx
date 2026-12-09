import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Modal,
  FlatList,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import Svg, { Path, G, Circle, Text as SvgText, Rect } from 'react-native-svg';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { fontSize, spacing, radius, type as T, shadow } from '../theme';
import { sheetWidth } from '../theme/layout';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { formatAmount, formatAmountShort } from '../utils/formatters';
import { formatMonthYear, addMonths, subMonths, parseISO, isSameMonth } from '../utils/dateUtils';
import { getCategoryById } from '../data/categories';
import { TransactionType, Transaction, RootStackParamList } from '../types';
import { useNavigation } from '@react-navigation/native';
import { useTourTarget } from '../components/Tour';
import { MonthAnalyticsCard } from '../components/MonthAnalyticsCard';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { tr, localeTag } from '../i18n';
import { signedAmount } from '../utils/amounts';

type Period = 'weekly' | 'monthly' | 'yearly' | 'period';

const PERIOD_LABELS: Record<Period, string> = {
  weekly: 'Еженедельно',
  monthly: 'Месяц',
  yearly: 'Год',
  period: 'Период',
};

function polarToCartesian(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function pieSlice(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  if (endDeg - startDeg >= 359.9) {
    const top = polarToCartesian(cx, cy, r, 0);
    const bot = polarToCartesian(cx, cy, r, 180);
    return `M ${top.x} ${top.y} A ${r} ${r} 0 1 1 ${bot.x} ${bot.y} A ${r} ${r} 0 1 1 ${top.x} ${top.y} Z`;
  }
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
}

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
  const navigation = useNavigation<Nav>();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [mode, setMode] = useState<TransactionType>('expense');
  const [period, setPeriod] = useState<Period>('monthly');
  const [periodModalVisible, setPeriodModalVisible] = useState(false);
  const [selectedCat, setSelectedCat] = useState<{ id: string; name: string; color: string; txs: Transaction[] } | null>(null);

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
  };

  const periodTitle = useMemo(() => {
    if (period === 'monthly') return formatMonthYear(currentDate);
    if (period === 'yearly') return currentDate.getFullYear().toString();
    if (period === 'weekly') {
      const { start, end } = getWeekBounds(currentDate, settings.startOfWeek);
      const fmt = (d: Date) => d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' });
      return `${fmt(start)} – ${fmt(end)}`;
    }
    return formatMonthYear(currentDate);
  }, [period, currentDate, settings.startOfWeek]);

  const periodTransactions = useMemo(() => {
    if (period === 'monthly') {
      return transactions.filter(t => isSameMonth(parseISO(t.date), currentDate));
    }
    if (period === 'yearly') {
      return transactions.filter(t => parseISO(t.date).getFullYear() === currentDate.getFullYear());
    }
    if (period === 'weekly') {
      const { start, end } = getWeekBounds(currentDate, settings.startOfWeek);
      return transactions.filter(t => { const d = parseISO(t.date); return d >= start && d <= end; });
    }
    return transactions.filter(t => isSameMonth(parseISO(t.date), currentDate));
  }, [transactions, currentDate, period, settings.startOfWeek]);

  const relevantTx = periodTransactions.filter(t => t.type === mode);
  const total = relevantTx.reduce((s, t) => s + signedAmount(t), 0);
  const incomeTotal = periodTransactions.filter(t => t.type === 'income').reduce((s, t) => s + signedAmount(t), 0);
  const expenseTotal = periodTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + signedAmount(t), 0);

  const catMap = new Map<string, number>();
  for (const t of relevantTx) {
    catMap.set(t.categoryId, (catMap.get(t.categoryId) ?? 0) + signedAmount(t));
  }
  const catData = Array.from(catMap.entries())
    .map(([id, amount]) => ({ id, amount, cat: getCategoryById(id) }))
    // A category whose refunds outweigh its purchases in the period has nothing to chart.
    .filter(d => d.cat && d.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const barMonths = useMemo(() => {
    const result = [];
    for (let i = 5; i >= 0; i--) {
      const d = subMonths(currentDate, i);
      const mt = transactions.filter(t => isSameMonth(parseISO(t.date), d));
      result.push({
        label: d.toLocaleString(localeTag(), { month: 'short' }),
        income: mt.filter(t => t.type === 'income').reduce((s, t) => s + signedAmount(t), 0),
        expense: mt.filter(t => t.type === 'expense').reduce((s, t) => s + signedAmount(t), 0),
      });
    }
    return result;
  }, [transactions, currentDate]);

  const barMax = Math.max(...barMonths.flatMap(m => [m.income, m.expense]), 1);

  const cx = 130, cy = 130, r = 110;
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
  const periodRef = useTourTarget('rep-period');
  const modeRef = useTourTarget('rep-mode');
  const chartRef = useTourTarget('rep-chart');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      <View style={styles.header} ref={periodRef} collapsable={false}>
        <TouchableOpacity onPress={() => navigate(-1)} style={styles.arrow}>
          <MaterialIcons name="chevron-left" size={28} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.monthTitle}>{periodTitle}</Text>
        <TouchableOpacity onPress={() => navigate(1)} style={styles.arrow}>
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

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        {total === 0 ? (
          <View style={styles.emptyChart}>
            <MaterialIcons name="pie-chart" size={56} color={colors.textTertiary} />
            <Text style={styles.emptyText}>{tr('Нет данных')}</Text>
          </View>
        ) : (
          <>
            <View style={styles.pieWrap} ref={chartRef} collapsable={false}>
              <Svg width={260} height={260}>
                <G>
                  {slices.map((s, i) => (
                    <Path key={i} d={pieSlice(cx, cy, r, s.start, s.end)} fill={s.cat?.color ?? colors.textTertiary} />
                  ))}
                </G>
                <Circle cx={cx} cy={cy} r={68} fill={colors.bg} />
                {labelSlices.map((s, i) => {
                  const midDeg = s.start + (s.end - s.start) / 2;
                  const pos = polarToCartesian(cx, cy, r + 14, midDeg);
                  return (
                    <SvgText key={i} x={pos.x} y={pos.y} fontSize={9} fill={colors.text} textAnchor="middle" alignmentBaseline="middle">
                      {Math.round(s.pct * 100)}%
                    </SvgText>
                  );
                })}
              </Svg>
              <Text style={styles.pieTotal}>{formatAmount(total, settings)}</Text>
            </View>

            <View style={styles.catList}>
              {catData.map((d) => {
                const pct = total > 0 ? Math.round((d.amount / total) * 100) : 0;
                return (
                  <TouchableOpacity
                    key={d.id}
                    style={styles.catRow}
                    onPress={() => setSelectedCat({
                      id: d.id,
                      name: d.cat?.name ?? '—',
                      color: d.cat?.color ?? colors.textTertiary,
                      txs: relevantTx.filter(t => t.categoryId === d.id),
                    })}
                  >
                    <View style={[styles.catColorBadge, { backgroundColor: d.cat?.color ?? colors.textTertiary }]}>
                      <Text style={styles.catPctText}>{pct}%</Text>
                    </View>
                    <Text style={styles.catName}>{d.cat?.name ?? '—'}</Text>
                    <Text style={[styles.catAmount, { color: mode === 'expense' ? colors.expense : colors.income }]}>
                      {formatAmount(d.amount, settings)}
                    </Text>
                    <MaterialIcons name="chevron-right" size={16} color={colors.textTertiary} />
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}

        {mode === 'expense' && period === 'monthly' && (
          <MonthAnalyticsCard month={currentDate} transactions={transactions} budgets={budgets} settings={settings} />
        )}

        <View style={styles.barSection}>
          <Text style={styles.barTitle}>{tr('Динамика за 6 месяцев')}</Text>
          <Svg width={320} height={160} style={{ alignSelf: 'center' }}>
            {barMonths.map((m, i) => {
              const colW = 320 / 6, barW = 10, maxH = 110, x = i * colW + colW / 2;
              const incH = barMax > 0 ? (m.income / barMax) * maxH : 0;
              const expH = barMax > 0 ? (m.expense / barMax) * maxH : 0;
              return (
                <G key={i}>
                  <Rect x={x - barW - 2} y={130 - incH} width={barW} height={Math.max(incH, 2)} rx={3} fill={colors.income} opacity={0.85} />
                  <Rect x={x + 2} y={130 - expH} width={barW} height={Math.max(expH, 2)} rx={3} fill={colors.expense} opacity={0.85} />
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

      <Modal visible={selectedCat !== null} transparent animationType="slide" onRequestClose={() => setSelectedCat(null)}>
        <TouchableOpacity style={styles.catModalOverlay} onPress={() => setSelectedCat(null)} activeOpacity={1}>
          <View style={styles.catModal} onStartShouldSetResponder={() => true}>
            <View style={styles.catModalHeader}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: selectedCat?.color }} />
              <Text style={styles.catModalTitle}>{selectedCat?.name}</Text>
              <Text style={[styles.catModalAmt, { color: mode === 'expense' ? colors.expense : colors.income }]}>
                {formatAmount(selectedCat?.txs.reduce((s, t) => s + signedAmount(t), 0) ?? 0, settings)}
              </Text>
              <TouchableOpacity onPress={() => setSelectedCat(null)}>
                <MaterialIcons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={selectedCat?.txs ?? []}
              keyExtractor={item => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.catTxRow}
                  onPress={() => { setSelectedCat(null); navigation.navigate('EditTransaction', { transactionId: item.id }); }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.catTxNote} numberOfLines={1}>{item.note || '—'}</Text>
                    <Text style={styles.catTxDate}>{new Date(item.date).toLocaleDateString(localeTag(), { day: '2-digit', month: 'short' })}</Text>
                  </View>
                  <Text style={[styles.catTxAmt, { color: mode === 'expense' && !item.isRefund ? colors.expense : colors.income }]}>
                    {item.isRefund ? '+' : ''}{formatAmount(item.amount, settings)}
                  </Text>
                </TouchableOpacity>
              )}
              ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border }} />}
              contentContainerStyle={{ paddingBottom: 24 }}
            />
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={periodModalVisible} transparent animationType="fade" onRequestClose={() => setPeriodModalVisible(false)}>
        <TouchableOpacity style={styles.overlay} onPress={() => setPeriodModalVisible(false)} activeOpacity={1}>
          <View style={styles.periodMenu}>
            {(Object.keys(PERIOD_LABELS) as Period[]).map(p => (
              <TouchableOpacity
                key={p}
                style={[styles.periodOption, period === p && styles.periodOptionActive]}
                onPress={() => { setPeriod(p); setPeriodModalVisible(false); }}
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
  monthTitle: { ...T.title2, color: colors.text, flex: 1, textTransform: 'capitalize' },
  periodSelector: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  periodText: { ...T.subhead, color: colors.primary, fontWeight: '500' },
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
  catAmount: { ...T.subhead, fontWeight: '600', fontVariant: ['tabular-nums'] },
  catModalOverlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  catModal: { ...sheetWidth, backgroundColor: colors.surface, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, maxHeight: '65%' },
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
