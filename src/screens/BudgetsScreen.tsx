import React, { useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet, Modal, TextInput } from 'react-native';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { BudgetCard } from '../components/BudgetCard';
import { budgetLimit, budgetActive } from '../utils/budgetPlan';
import { isIncomeCategory } from '../data/categories';
import { fontSize, spacing, radius, type as T } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { tr } from '../i18n';
import { formatMonthYear } from '../utils/dateUtils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function BudgetsScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const budgets = useBudgetsStore(s => s.budgets);
  const getBudgetPeriodRange = useBudgetsStore(s => s.getBudgetPeriodRange);
  const getCategoryTotal = useTransactionsStore(s => s.getCategoryTotal);
  const settings = useSettingsStore(s => s.settings);
  const updateSettings = useSettingsStore(s => s.update);
  const [planOpen, setPlanOpen] = useState(false);
  const [daysStr, setDaysStr] = useState('');
  const [incomeStr, setIncomeStr] = useState('');
  const [limitStr, setLimitStr] = useState('');
  const openPlan = () => {
    setDaysStr((settings.incomeDays ?? []).join(', '));
    setIncomeStr(settings.incomeAmount ? String(settings.incomeAmount) : '');
    setLimitStr(settings.monthlyLimit ? String(settings.monthlyLimit) : '');
    setPlanOpen(true);
  };
  const savePlan = () => {
    const days = [...new Set(daysStr.split(/[^0-9]+/).map(Number).filter(d => d >= 1 && d <= 31))].sort((a, b) => a - b);
    const num = (s: string) => { const n = parseFloat(s.replace(/\s/g, '').replace(',', '.')); return n > 0 ? n : undefined; };
    updateSettings({ incomeDays: days, incomeAmount: num(incomeStr), monthlyLimit: num(limitStr) });
    setPlanOpen(false);
  };

  const now = new Date();

  const allStats = useMemo(() => {
    // A budget loaded from the plan only for other months has nothing this month.
    return budgets.filter(b => budgetActive(b, now) || !b.months).map(b => {
      const { start, end } = getBudgetPeriodRange(b, now);
      const spent = getCategoryTotal(b.categoryId, start, end);
      return { budget: b, spent, limit: budgetLimit(b, now), income: isIncomeCategory(b.categoryId) };
    });
  }, [budgets, now]);
  // Spending limits and income plans are listed apart; the summary is about spending.
  const budgetStats = allStats.filter(s => !s.income);
  const incomeStats = allStats.filter(s => s.income);

  const totalLimit = budgetStats.reduce((s, b) => s + b.limit, 0);
  const totalSpent = budgetStats.reduce((s, bs) => s + bs.spent, 0);
  const planIncome = incomeStats.reduce((s, b) => s + b.limit, 0);
  const gotIncome = incomeStats.reduce((s, b) => s + b.spent, 0);
  const totalPercent = totalLimit > 0 ? Math.min(totalSpent / totalLimit, 1) : 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{tr('Бюджет')}</Text>
          <Text style={styles.subtitle}>{formatMonthYear(now)}</Text>
        </View>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => navigation.navigate('AddBudget')}
        >
          <MaterialIcons name="add" size={22} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Income and the month's limit: the base for «Свободно до дохода» and the forecast. */}
        <TouchableOpacity style={styles.planCard} onPress={openPlan} activeOpacity={0.8}>
          <MaterialIcons name="event-available" size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.planTitle}>{tr('Доход и общий лимит')}</Text>
            <Text style={styles.planText}>
              {settings.incomeDays?.length ? tr('Доход {v0}', { v0: settings.incomeDays.map(d => tr('{d}-го', { d })).join(tr(' и ')) }) : tr('Дата дохода не указана')}
              {' · '}
              {settings.monthlyLimit ? tr('лимит {v0}', { v0: formatAmount(settings.monthlyLimit, settings) }) : tr('лимит = сумма бюджетов')}
            </Text>
          </View>
          <MaterialIcons name="chevron-right" size={22} color={colors.textTertiary} />
        </TouchableOpacity>

        {/* Summary Card */}
        {budgetStats.length > 0 && (
          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <View>
                <Text style={styles.summaryLabel}>{tr('Потрачено')}</Text>
                <Text style={[styles.summaryAmount, { color: totalPercent >= 1 ? colors.expense : colors.text }]}>
                  {formatAmount(totalSpent, settings)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.summaryLabel}>{tr('Лимит')}</Text>
                <Text style={styles.summaryAmount}>{formatAmount(totalLimit, settings)}</Text>
              </View>
            </View>
            <View style={styles.barBg}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${totalPercent * 100}%` as any,
                    backgroundColor: totalPercent >= 1 ? colors.expense : totalPercent >= 0.8 ? colors.warning : colors.success,
                  },
                ]}
              />
            </View>
            <Text style={styles.percentLabel}>
              {Math.round(totalPercent * 100)}{tr('% от общего бюджета')}
            </Text>
          </View>
        )}

        {/* Budget list */}
        {allStats.length === 0 ? (
          <View style={styles.empty}>
            <MaterialIcons name="pie-chart" size={56} color={colors.textTertiary} />
            <Text style={styles.emptyTitle}>{tr('Нет бюджетов')}</Text>
            <Text style={styles.emptyHint}>{tr('Лимит расходов или план доходов по категории')}</Text>
            <TouchableOpacity
              style={styles.createBtn}
              onPress={() => navigation.navigate('AddBudget')}
            >
              <Text style={styles.createBtnText}>{tr('Создать бюджет')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.list}>
            {budgetStats.length > 0 && incomeStats.length > 0 && <Text style={styles.section}>{tr('РАСХОДЫ')}</Text>}
            {budgetStats.map(({ budget, spent, limit }) => (
              <BudgetCard
                key={budget.id}
                budget={budget}
                spent={spent}
                limit={limit}
                onPress={() => navigation.navigate('EditBudget', { budgetId: budget.id })}
              />
            ))}
            {incomeStats.length > 0 && (
              <>
                <View style={styles.sectionRow}>
                  <Text style={styles.section}>{tr('ДОХОДЫ')}</Text>
                  <Text style={styles.sectionValue}>{formatAmount(gotIncome, settings)} {tr('из')} {formatAmount(planIncome, settings)}</Text>
                </View>
                {incomeStats.map(({ budget, spent, limit }) => (
                  <BudgetCard
                    key={budget.id}
                    budget={budget}
                    spent={spent}
                    limit={limit}
                    onPress={() => navigation.navigate('EditBudget', { budgetId: budget.id })}
                  />
                ))}
              </>
            )}
          </View>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      <Modal visible={planOpen} transparent animationType="fade" onRequestClose={() => setPlanOpen(false)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setPlanOpen(false)}>
          <View style={styles.modalBox} onStartShouldSetResponder={() => true}>
            <Text style={styles.modalTitle}>{tr('Доход и общий лимит')}</Text>
            <Text style={styles.modalLabel}>{tr('Дни получения дохода')}</Text>
            <TextInput style={styles.modalInput} value={daysStr} onChangeText={setDaysStr} keyboardType="numbers-and-punctuation"
              placeholder={tr('Например: 10, 25')} placeholderTextColor={colors.textTertiary} />
            <Text style={styles.modalHint}>{tr('Число месяца; аванс и зарплату укажите через запятую')}</Text>
            <Text style={styles.modalLabel}>{tr('Сумма одного поступления (необязательно)')}</Text>
            <TextInput style={styles.modalInput} value={incomeStr} onChangeText={setIncomeStr} keyboardType="decimal-pad"
              placeholder={tr('Для прогноза на конец месяца')} placeholderTextColor={colors.textTertiary} />
            <Text style={styles.modalLabel}>{tr('Общий лимит расходов на месяц')}</Text>
            <TextInput style={styles.modalInput} value={limitStr} onChangeText={setLimitStr} keyboardType="decimal-pad"
              placeholder={tr('Пусто — сумма бюджетов ({v0})', { v0: formatAmount(totalLimit, settings) })} placeholderTextColor={colors.textTertiary} />
            <TouchableOpacity style={styles.modalSave} onPress={savePlan}>
              <Text style={styles.modalSaveText}>{tr('Сохранить')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <TouchableOpacity
        style={styles.fab}
        onPress={() => navigation.navigate('AddBudget')}
        activeOpacity={0.85}
      >
        <MaterialIcons name="add" size={28} color={colors.white} />
      </TouchableOpacity>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  planCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, marginHorizontal: spacing.lg, marginBottom: spacing.md },
  planTitle: { ...T.headline, color: colors.text },
  planText: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center' },
  modalBox: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg, width: 360, maxWidth: '92%' },
  modalTitle: { ...T.headline, color: colors.text, textAlign: 'center', marginBottom: spacing.md },
  modalLabel: { fontSize: fontSize.sm, fontWeight: '600', color: colors.textSecondary, marginTop: spacing.sm, marginBottom: 6 },
  modalInput: { backgroundColor: colors.cardAlt, color: colors.text, fontSize: fontSize.md, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 10 },
  modalHint: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 4 },
  modalSave: { marginTop: spacing.lg, backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.sm + 2, alignItems: 'center' },
  modalSaveText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
  backBtn: { padding: spacing.xs, marginRight: spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: { ...T.title2, color: colors.text },
  subtitle: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primaryBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { flex: 1 },
  summaryCard: {
    backgroundColor: colors.card,
    marginHorizontal: spacing.lg,
    borderRadius: radius.xl,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.md },
  summaryLabel: { fontSize: fontSize.xs, color: colors.textSecondary, marginBottom: 2 },
  summaryAmount: { fontSize: fontSize.xl, fontWeight: '700', color: colors.text },
  barBg: {
    height: 8,
    backgroundColor: colors.border,
    borderRadius: radius.round,
    overflow: 'hidden',
    marginBottom: spacing.sm,
  },
  barFill: { height: '100%', borderRadius: radius.round },
  percentLabel: { fontSize: fontSize.xs, color: colors.textSecondary, textAlign: 'right' },
  list: { paddingHorizontal: spacing.lg },
  section: { ...T.sectionHeader, color: colors.textSecondary, marginTop: spacing.sm, marginBottom: spacing.sm },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.md },
  sectionValue: { fontSize: fontSize.xs, color: colors.textSecondary },
  empty: {
    flex: 1,
    alignItems: 'center',
    paddingTop: spacing.xxl * 2,
    gap: spacing.sm,
  },
  emptyTitle: { fontSize: fontSize.xl, fontWeight: '700', color: colors.textSecondary },
  emptyHint: { fontSize: fontSize.sm, color: colors.textTertiary },
  createBtn: {
    marginTop: spacing.md,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.round,
  },
  createBtnText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 8,
  },
});
}


