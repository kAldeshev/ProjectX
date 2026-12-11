import React, { useMemo } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Text } from './AppText';
import { Transaction, Budget, AppSettings } from '../types';
import { monthAnalytics, mandatoryCategories } from '../utils/planning';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { formatAmount } from '../utils/formatters';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { tr } from '../i18n';
import { spacing, radius, fontSize, type as T } from '../theme';

interface Props {
  month: Date;
  transactions: Transaction[];
  budgets: Budget[];
  settings: AppSettings;
}

/**
 * The month's spending in context: against the previous month and the six-month average,
 * per day, and split into mandatory payments and everyday spending.
 */
export function MonthAnalyticsCard({ month, transactions, budgets, settings, onOpen }: Props & { onOpen?: (mandatory: boolean) => void }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Mandatory payments are marked on categories: redraw when they change.
  const cats = useCategoriesStore(s => s.customCategories);
  const a = useMemo(() => monthAnalytics(transactions, month), [transactions, month, cats]);
  const money = (n: number) => formatAmount(n, settings);
  const now = new Date();
  const running = month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth();

  // More spending is red, less is green.
  const delta = (pct: number | null) => {
    if (pct === null) return <Text style={styles.deltaNone}>{tr('нет данных')}</Text>;
    const up = pct > 0;
    return (
      <Text style={[styles.delta, { color: Math.abs(pct) < 1 ? colors.textSecondary : up ? colors.expense : colors.income }]}>
        {up ? '▲' : '▼'} {Math.abs(Math.round(pct))}%
      </Text>
    );
  };

  const total = Math.max(a.mandatory + Math.max(a.variable, 0), 1);
  const mandatoryShare = Math.max(0, Math.min(1, a.mandatory / total));

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{tr('Сравнение')} {running ? tr('(на {v0}-е число)', { v0: now.getDate() }) : ''}</Text>
      <View style={styles.row}>
        <Text style={styles.label}>{tr('С прошлым месяцем')}</Text>
        <Text style={styles.value}>{money(a.prevExpense)}</Text>
        {delta(a.vsPrev)}
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>{tr('Со средним за 6 мес.')}</Text>
        <Text style={styles.value}>{money(a.avg6)}</Text>
        {delta(a.vsAvg6)}
      </View>
      <View style={[styles.row, styles.rowLast]}>
        <Text style={styles.label}>{tr('В среднем в день')}</Text>
        <Text style={[styles.value, { fontWeight: '700' }]}>{money(a.avgDaily)}</Text>
        <View style={{ width: 64 }} />
      </View>

      <Text style={[styles.title, { marginTop: spacing.md }]}>{tr('Обязательные и повседневные')}</Text>
      <View style={styles.split}>
        <TouchableOpacity style={[styles.splitPart, { flex: mandatoryShare, backgroundColor: colors.warning }]} onPress={() => onOpen?.(true)} />
        <TouchableOpacity style={[styles.splitPart, { flex: 1 - mandatoryShare, backgroundColor: colors.primary }]} onPress={() => onOpen?.(false)} />
      </View>
      <View style={styles.legend}>
        <TouchableOpacity style={styles.legendItem} onPress={() => onOpen?.(true)}>
          <View style={[styles.dot, { backgroundColor: colors.warning }]} />
          <Text style={styles.legendText}>{tr('Обязательные')} {money(a.mandatory)}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.legendItem} onPress={() => onOpen?.(false)}>
          <View style={[styles.dot, { backgroundColor: colors.primary }]} />
          <Text style={styles.legendText}>{tr('Повседневные')} {money(a.variable)}</Text>
        </TouchableOpacity>
      </View>
      {mandatoryCategories().length === 0 && (
        <Text style={styles.hint}>{tr('Отметьте обязательные платежи в «Категориях», чтобы видеть это разделение.')}</Text>
      )}
    </View>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    card: { marginHorizontal: spacing.md, marginTop: spacing.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
    title: { ...T.sectionHeader, color: colors.textSecondary, marginBottom: 6 },
    row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, gap: spacing.sm },
    rowLast: { borderBottomWidth: 0 },
    label: { flex: 1, ...T.subhead, color: colors.text },
    value: { ...T.subhead, color: colors.text, fontVariant: ['tabular-nums'] },
    delta: { width: 64, textAlign: 'right', fontSize: fontSize.sm, fontWeight: '700' },
    deltaNone: { width: 64, textAlign: 'right', fontSize: fontSize.xs, color: colors.textTertiary },
    split: { flexDirection: 'row', height: 14, borderRadius: radius.round, overflow: 'hidden', backgroundColor: colors.fill, marginTop: 4 },
    splitPart: { height: '100%' },
    legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    legendText: { fontSize: fontSize.sm, color: colors.text },
    hint: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: spacing.sm },
  });
}
