import React, { useMemo } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Text } from './AppText';
import { Budget } from '../types';
import { getCategoryById } from '../data/categories';
import { CategoryIcon } from './CategoryIcon';
import { fontSize, spacing, radius } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { tr } from '../i18n';
import { useSettingsStore } from '../store/useSettingsStore';

interface Props {
  budget: Budget;
  spent: number;
  /** The month's limit (a plan by months may differ from budget.limit). */
  limit?: number;
  onPress?: () => void;
}

export function BudgetCard({ budget, spent, limit: monthLimit, onPress }: Props) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const settings = useSettingsStore(s => s.settings);
  const category = getCategoryById(budget.categoryId);

  // An income budget is a plan: getting more than planned is good, so its colours run the other way.
  const income = category?.type === 'income';
  const limit = monthLimit ?? budget.limit;
  const percent = limit > 0 ? Math.min(spent / limit, 1) : 0;
  const remaining = limit - spent;
  const isOver = !income && remaining < 0;

  const barColor = income
    ? (percent >= 1 ? colors.income : colors.expense)
    : percent >= 1 ? colors.expense : percent >= 0.8 ? colors.warning : colors.success;

  const periodLabel = category?.mandatory && budget.period !== 'yearly'
    ? tr('Обязательный платёж{v0}', { v0: category.mandatoryDay ? tr(' · до {dueDay}-го', { dueDay: category.mandatoryDay }) : '' })
    : budget.months && Object.keys(budget.months).length ? tr('Мес. · план по месяцам')
    : { weekly: tr('Мес.'), monthly: tr('Мес.'), yearly: tr('Год') }[budget.period];

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.8}>
      <View style={styles.header}>
        <CategoryIcon
          icon={category?.icon ?? 'more-horiz'}
          color={category?.color ?? colors.textSecondary}
          size="sm"
        />
        <View style={styles.headerInfo}>
          <Text style={styles.name}>{category?.name ?? tr('Категория')}</Text>
          <Text style={styles.period}>{periodLabel}</Text>
        </View>
        <View style={styles.amounts}>
          <Text style={[styles.spent, { color: isOver ? colors.expense : income ? colors.income : colors.text }]}>
            {formatAmount(spent, settings)}
          </Text>
          <Text style={styles.limit}>/ {formatAmount(limit, settings)}</Text>
        </View>
      </View>

      <View style={styles.barBg}>
        <View
          style={[
            styles.barFill,
            { width: `${percent * 100}%` as any, backgroundColor: barColor },
          ]}
        />
      </View>

      <View style={styles.footer}>
        <Text style={[styles.remaining, { color: isOver ? colors.expense : colors.textSecondary }]}>
          {income
            ? (remaining <= 0 ? tr('План выполнен{v0}', { v0: remaining < 0 ? tr(', сверх плана {v0}', { v0: formatAmount(-remaining, settings) }) : '' }) : tr('Ещё ожидается: {v0}', { v0: formatAmount(remaining, settings) }))
            : isOver
              ? tr('Перерасход: {v0}', { v0: formatAmount(Math.abs(remaining), settings) })
              : tr('Остаток: {v0}', { v0: formatAmount(remaining, settings) })}
        </Text>
        <Text style={styles.percentText}>{Math.round(percent * 100)}%</Text>
      </View>
    </TouchableOpacity>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  headerInfo: { flex: 1 },
  name: { fontSize: fontSize.md, fontWeight: '500', color: colors.text },
  period: { fontSize: fontSize.xs, color: colors.textTertiary },
  amounts: { alignItems: 'flex-end' },
  spent: { fontSize: fontSize.md, fontWeight: '600' },
  limit: { fontSize: fontSize.xs, color: colors.textSecondary },
  barBg: {
    height: 6,
    backgroundColor: colors.border,
    borderRadius: radius.round,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: radius.round,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  remaining: { fontSize: fontSize.xs },
  percentText: { fontSize: fontSize.xs, color: colors.textSecondary },
  });
}
