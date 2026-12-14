import React, { useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet, Modal, TextInput } from 'react-native';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BudgetMode, RootStackParamList } from '../types';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { BudgetCard } from '../components/BudgetCard';
import { Row } from '../components/SettingsList';
import { useIsDesktop } from '../desktop';
import { budgetLimit, budgetActive } from '../utils/budgetPlan';
import { budgetMode, limitAllocation, mandatoryCategories, monthlyLimit, categorySpent, dueDate } from '../utils/planning';
import { isIncomeCategory } from '../data/categories';
import { fontSize, spacing, radius, type as T } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { signedAmount } from '../utils/amounts';
import { tr } from '../i18n';
import { formatMonthYear } from '../utils/dateUtils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const MODES: { value: BudgetMode; label: string; desc: string }[] = [
  { value: 'limit', label: 'Общий лимит', desc: 'Одна сумма на все траты месяца. Бюджеты по категориям не используются.' },
  { value: 'budget', label: 'Бюджет', desc: 'Суммы на отдельные категории. Лимит месяца — их сумма вместе с обязательными платежами.' },
  { value: 'combined', label: 'Комбинированный', desc: 'Общий лимит и бюджеты на отдельные категории внутри него. Остаток лимита — на всё остальное.' },
];

/**
 * «Бюджет / Лимит»: how spending is planned (one total limit, budgets by category, or both),
 * the income days, the mandatory payments marked on categories and the category budgets.
 */
export function BudgetsScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const budgets = useBudgetsStore(s => s.budgets);
  const getBudgetPeriodRange = useBudgetsStore(s => s.getBudgetPeriodRange);
  const transactions = useTransactionsStore(s => s.transactions);
  const getCategoryTotal = useTransactionsStore(s => s.getCategoryTotal);
  const settings = useSettingsStore(s => s.settings);
  const updateSettings = useSettingsStore(s => s.update);
  const desktop = useIsDesktop();
  const cats = useCategoriesStore(s => s.customCategories);
  const mode = budgetMode(settings);
  const money = (n: number) => formatAmount(n, settings);

  const [edit, setEdit] = useState<'income' | 'limit' | null>(null);
  const [daysStr, setDaysStr] = useState('');
  const [incomeStr, setIncomeStr] = useState('');
  const [limitStr, setLimitStr] = useState('');
  const num = (s: string) => { const n = parseFloat(s.replace(/\s/g, '').replace(',', '.')); return n > 0 ? n : undefined; };
  const openIncome = () => {
    setDaysStr((settings.incomeDays ?? []).join(', '));
    setIncomeStr(settings.incomeAmount ? String(settings.incomeAmount) : '');
    setEdit('income');
  };
  const openLimit = () => {
    setLimitStr(settings.monthlyLimit ? String(settings.monthlyLimit) : '');
    setEdit('limit');
  };
  const save = () => {
    if (edit === 'income') {
      const days = [...new Set(daysStr.split(/[^0-9]+/).map(Number).filter(d => d >= 1 && d <= 31))].sort((a, b) => a - b);
      updateSettings({ incomeDays: days, incomeAmount: num(incomeStr) });
    } else if (edit === 'limit') {
      updateSettings({ monthlyLimit: num(limitStr) });
    }
    setEdit(null);
  };

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

  // Category budgets are set aside in the «total limit» mode: kept, but not shown.
  const stats = useMemo(() => {
    if (mode === 'limit') return [];
    return budgets.filter(b => budgetActive(b, now) || !b.months).map(b => {
      const { start, end } = getBudgetPeriodRange(b, now);
      return { budget: b, spent: getCategoryTotal(b.categoryId, start, end), limit: budgetLimit(b, now), income: isIncomeCategory(b.categoryId) };
    });
  }, [budgets, mode, transactions, cats]);
  const monthStats = stats.filter(s => !s.income && s.budget.period !== 'yearly');
  const yearStats = stats.filter(s => !s.income && s.budget.period === 'yearly');
  const incomeStats = stats.filter(s => s.income);
  const planIncome = incomeStats.reduce((s, b) => s + b.limit, 0);
  const gotIncome = incomeStats.reduce((s, b) => s + b.spent, 0);
  const hiddenCount = mode === 'limit' ? budgets.length : 0;

  const alloc = useMemo(() => limitAllocation(settings, budgets, now), [settings, budgets, cats]);
  const limit = monthlyLimit(settings, budgets, now);
  const spent = useMemo(() => transactions
    .filter(t => t.type === 'expense' && new Date(t.date) >= monthStart && new Date(t.date) <= monthEnd)
    .reduce((s, t) => s + signedAmount(t), 0), [transactions]);
  const used = limit > 0 ? Math.min(Math.max(spent / limit, 0), 1) : 0;
  const free = limit - alloc.total;

  const mandatory = useMemo(() => mandatoryCategories().map(c => {
    const paid = Math.max(0, categorySpent(transactions, c.id, monthStart, monthEnd));
    const day = dueDate(now.getFullYear(), now.getMonth(), c.mandatoryDay ?? 31);
    const passed = day < new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const amount = c.mandatoryAmount ?? 0;
    const status = paid >= amount - 0.5 || (passed && paid > 0) ? 'paid' : passed ? 'overdue' : 'waiting';
    return { cat: c, paid, amount, status };
  }), [transactions, cats]);

  const limitText = mode === 'budget'
    ? tr('Сумма бюджетов и обязательных платежей')
    : settings.monthlyLimit ? tr('Задан вручную') : tr('Не задан — нажмите, чтобы указать');

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      <View style={styles.header}>
        {/* On the desktop this is a sidebar page (a tab), with nothing to go back to. */}
        {!navigation.getParent() && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.backBtn}>
            <MaterialIcons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{tr('Бюджет / Лимит')}</Text>
          <Text style={styles.subtitle}>{formatMonthYear(now)}</Text>
        </View>
        {mode !== 'limit' && (
          <TouchableOpacity style={styles.addBtn} onPress={() => navigation.navigate('AddBudget')} accessibilityLabel={tr('Новый бюджет')}>
            <MaterialIcons name="add" size={22} color={colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* What the two words mean */}
        <View style={styles.intro}>
          <Text style={styles.introText}>
            <Text style={styles.introStrong}>{tr('Лимит')}</Text>
            {' — '}{tr('одна сумма, которую вы разрешаете себе потратить за месяц на всё. Например, доход 500 000, откладываете 20% — лимит 400 000.')}
          </Text>
          <Text style={[styles.introText, { marginTop: 6 }]}>
            <Text style={styles.introStrong}>{tr('Бюджет')}</Text>
            {' — '}{tr('отдельные суммы на категории: продукты, кафе, транспорт.')}
          </Text>
        </View>

        {/* Mode */}
        <View style={styles.modeRow}>
          {MODES.map(m => (
            <TouchableOpacity key={m.value} style={[styles.modeBtn, mode === m.value && styles.modeBtnActive]}
              onPress={() => updateSettings({ budgetMode: m.value })} accessibilityRole="radio" accessibilityState={{ selected: mode === m.value }}>
              <Text style={[styles.modeText, mode === m.value && styles.modeTextActive]} numberOfLines={1} adjustsFontSizeToFit>{tr(m.label)}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.modeDesc}>
          {tr(MODES.find(m => m.value === mode)!.desc)}
          {hiddenCount > 0 ? ` ${tr('Бюджеты категорий ({v0}) сохранены и вернутся, если выбрать другой режим.', { v0: hiddenCount })}` : ''}
        </Text>

        {/* Limit */}
        <TouchableOpacity style={styles.card} onPress={mode === 'budget' ? undefined : openLimit} activeOpacity={mode === 'budget' ? 1 : 0.8}>
          <View style={styles.cardHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{tr('Лимит на месяц')}</Text>
              <Text style={styles.cardSub}>{limitText}</Text>
            </View>
            <Text style={styles.bigValue}>{limit > 0 ? money(limit) : '—'}</Text>
            {mode !== 'budget' && <MaterialIcons name="edit" size={18} color={colors.textTertiary} />}
          </View>
          {limit > 0 && (
            <>
              <View style={styles.barBg}>
                <View style={[styles.barFill, { width: `${used * 100}%` as any, backgroundColor: used >= 1 ? colors.expense : used >= 0.8 ? colors.warning : colors.success }]} />
              </View>
              <Text style={styles.barText}>
                {tr('Потрачено')} {money(spent)} · {spent <= limit ? tr('осталось {v0}', { v0: money(limit - spent) }) : tr('сверх лимита {v0}', { v0: money(spent - limit) })}
              </Text>
            </>
          )}
          {mode !== 'budget' && limit > 0 && (alloc.total > 0) && (
            <View style={styles.allocBox}>
              {mode === 'combined' && alloc.budgets > 0 && <Line label={tr('Бюджеты категорий')} value={money(alloc.budgets)} styles={styles} />}
              {alloc.mandatory > 0 && <Line label={mode === 'combined' ? tr('Обязательные платежи вне бюджетов') : tr('Обязательные платежи')} value={money(alloc.mandatory)} styles={styles} />}
              <Line label={tr('Свободный остаток лимита')} value={money(free)} strong color={free < 0 ? colors.expense : undefined} styles={styles} />
              {free < 0 && <Text style={styles.warn}>{tr('Распределено больше лимита на {v0}', { v0: money(-free) })}</Text>}
            </View>
          )}
        </TouchableOpacity>

        {/* Income */}
        <TouchableOpacity style={[styles.card, styles.rowCard]} onPress={openIncome} activeOpacity={0.8}>
          <MaterialIcons name="event-available" size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{tr('Доход')}</Text>
            <Text style={styles.cardSub}>
              {settings.incomeDays?.length ? tr('Доход {v0}', { v0: settings.incomeDays.map(d => tr('{d}-го', { d })).join(tr(' и ')) }) : tr('Дата дохода не указана')}
              {settings.incomeAmount ? ` · ${money(settings.incomeAmount)}` : ''}
            </Text>
          </View>
          <MaterialIcons name="chevron-right" size={22} color={colors.textTertiary} />
        </TouchableOpacity>

        {/* The bar above the phone's operations list: the desktop shows the limit on «Обзор» instead. */}
        {!desktop && (
          <View style={[styles.card, { padding: 0, overflow: 'hidden' }]}>
            <Row icon="flag" tint="#30D158" label={tr('Полоска в «Операциях»')}
              hint={tr('Полоска над списком: сколько осталось лимита и сколько свободно до дохода')}
              toggle={settings.planBarEnabled !== false} onToggle={v => updateSettings({ planBarEnabled: v })} colors={colors} last />
          </View>
        )}

        {/* Mandatory payments: marks on categories */}
        <View style={styles.sectionRow}>
          <Text style={styles.section}>{tr('ОБЯЗАТЕЛЬНЫЕ ПЛАТЕЖИ')}</Text>
          {mandatory.length > 0 && <Text style={styles.sectionValue}>{money(mandatory.reduce((s, m) => s + m.amount, 0))}</Text>}
        </View>
        <View style={styles.listCard}>
          {mandatory.map(({ cat, paid, amount, status }, i) => (
            <TouchableOpacity key={cat.id} style={[styles.mRow, i > 0 && styles.mRowSep]} onPress={() => navigation.navigate('Categories', { editId: cat.id })}>
              <View style={{ flex: 1 }}>
                <Text style={styles.mName} numberOfLines={1}>{cat.name}</Text>
                <Text style={[styles.mStatus, status === 'overdue' && { color: colors.expense }, status === 'paid' && { color: colors.success }]}>
                  {status === 'paid' ? tr('Оплачено {v0}', { v0: money(paid) })
                    : status === 'overdue' ? tr('Просрочен — до {d}-го', { d: cat.mandatoryDay ?? 31 })
                    : paid > 0 ? tr('Оплачено {v0}, ждём остаток до {d}-го', { v0: money(paid), d: cat.mandatoryDay ?? 31 })
                    : tr('Ожидается до {d}-го', { d: cat.mandatoryDay ?? 31 })}
                </Text>
              </View>
              <Text style={styles.mAmount}>{money(amount)}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={[styles.mRow, mandatory.length > 0 && styles.mRowSep]} onPress={() => navigation.navigate('Categories')}>
            <MaterialIcons name="add-circle-outline" size={20} color={colors.primary} />
            <Text style={styles.mAdd}>{tr('Отметить обязательный платёж в категориях')}</Text>
          </TouchableOpacity>
        </View>

        {/* Category budgets */}
        {mode !== 'limit' && (
          stats.length === 0 ? (
            <View style={styles.empty}>
              <MaterialIcons name="pie-chart" size={48} color={colors.textTertiary} />
              <Text style={styles.emptyTitle}>{tr('Нет бюджетов')}</Text>
              <Text style={styles.emptyHint}>{tr('Лимит расходов или план доходов по категории')}</Text>
              <TouchableOpacity style={styles.createBtn} onPress={() => navigation.navigate('AddBudget')}>
                <Text style={styles.createBtnText}>{tr('Создать бюджет')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View>
              {monthStats.length > 0 && <Text style={styles.section}>{tr('БЮДЖЕТЫ НА МЕСЯЦ')}</Text>}
              {monthStats.map(({ budget, spent: sp, limit: l }) => (
                <BudgetCard key={budget.id} budget={budget} spent={sp} limit={l} onPress={() => navigation.navigate('EditBudget', { budgetId: budget.id })} />
              ))}
              {yearStats.length > 0 && <Text style={styles.section}>{tr('НА ГОД · НЕ ВХОДЯТ В МЕСЯЧНЫЙ ЛИМИТ')}</Text>}
              {yearStats.map(({ budget, spent: sp, limit: l }) => (
                <BudgetCard key={budget.id} budget={budget} spent={sp} limit={l} onPress={() => navigation.navigate('EditBudget', { budgetId: budget.id })} />
              ))}
              {incomeStats.length > 0 && (
                <>
                  <View style={styles.sectionRow}>
                    <Text style={styles.section}>{tr('ДОХОДЫ')}</Text>
                    <Text style={styles.sectionValue}>{money(gotIncome)} {tr('из')} {money(planIncome)}</Text>
                  </View>
                  {incomeStats.map(({ budget, spent: sp, limit: l }) => (
                    <BudgetCard key={budget.id} budget={budget} spent={sp} limit={l} onPress={() => navigation.navigate('EditBudget', { budgetId: budget.id })} />
                  ))}
                </>
              )}
            </View>
          )
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      <Modal visible={edit !== null} transparent animationType="fade" onRequestClose={() => setEdit(null)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setEdit(null)}>
          <View style={styles.modalBox} onStartShouldSetResponder={() => true}>
            {edit === 'income' ? (
              <>
                <Text style={styles.modalTitle}>{tr('Доход')}</Text>
                <Text style={styles.modalLabel}>{tr('Дни получения дохода')}</Text>
                <TextInput style={styles.modalInput} value={daysStr} onChangeText={setDaysStr} keyboardType="numbers-and-punctuation"
                  placeholder={tr('Например: 10, 25')} placeholderTextColor={colors.textTertiary} />
                <Text style={styles.modalHint}>{tr('Число месяца; аванс и зарплату укажите через запятую')}</Text>
                <Text style={styles.modalLabel}>{tr('Сумма одного поступления (необязательно)')}</Text>
                <TextInput style={styles.modalInput} value={incomeStr} onChangeText={setIncomeStr} keyboardType="decimal-pad"
                  placeholder={tr('Для прогноза на конец месяца')} placeholderTextColor={colors.textTertiary} />
              </>
            ) : (
              <>
                <Text style={styles.modalTitle}>{tr('Лимит на месяц')}</Text>
                <TextInput style={styles.modalInput} value={limitStr} onChangeText={setLimitStr} keyboardType="decimal-pad" autoFocus
                  placeholder={tr('Сумма на все траты месяца')} placeholderTextColor={colors.textTertiary} />
                <Text style={styles.modalHint}>
                  {mode === 'combined'
                    ? tr('Бюджеты категорий и обязательные платежи входят в эту сумму. Пусто — лимит равен их сумме ({v0}).', { v0: money(alloc.total) })
                    : tr('Обязательные платежи входят в эту сумму.')}
                </Text>
              </>
            )}
            <TouchableOpacity style={styles.modalSave} onPress={save}>
              <Text style={styles.modalSaveText}>{tr('Сохранить')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {mode !== 'limit' && (
        <TouchableOpacity style={styles.fab} onPress={() => navigation.navigate('AddBudget')} activeOpacity={0.85} accessibilityLabel={tr('Новый бюджет')}>
          <MaterialIcons name="add" size={28} color={colors.white} />
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

function Line({ label, value, strong, color, styles }: { label: string; value: string; strong?: boolean; color?: string; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.line}>
      <Text style={[styles.lineLabel, strong && styles.strong]} numberOfLines={2}>{label}</Text>
      <Text style={[styles.lineValue, strong && styles.strong, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
    backBtn: { padding: spacing.xs, marginRight: spacing.sm },
    title: { ...T.title2, color: colors.text },
    subtitle: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
    addBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryBg, alignItems: 'center', justifyContent: 'center' },
    scroll: { flex: 1, paddingHorizontal: spacing.lg },
    intro: { backgroundColor: colors.primaryBg, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md },
    introText: { fontSize: fontSize.sm, color: colors.text, lineHeight: 19 },
    introStrong: { fontWeight: '700' },
    modeRow: { flexDirection: 'row', gap: 6, backgroundColor: colors.card, borderRadius: radius.lg, padding: 4 },
    modeBtn: { flex: 1, paddingVertical: 9, paddingHorizontal: 4, borderRadius: radius.md, alignItems: 'center' },
    modeBtnActive: { backgroundColor: colors.primary },
    modeText: { fontSize: fontSize.sm, fontWeight: '600', color: colors.textSecondary },
    modeTextActive: { color: colors.white },
    modeDesc: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 6, marginBottom: spacing.md, lineHeight: 16 },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md },
    rowCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    cardTitle: { ...T.headline, color: colors.text },
    cardSub: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
    bigValue: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
    barBg: { height: 8, backgroundColor: colors.border, borderRadius: radius.round, overflow: 'hidden', marginTop: spacing.md },
    barFill: { height: '100%', borderRadius: radius.round },
    barText: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 6 },
    allocBox: { marginTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 4 },
    line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, gap: spacing.md },
    lineLabel: { flex: 1, fontSize: fontSize.sm, color: colors.text },
    lineValue: { fontSize: fontSize.sm, color: colors.text, fontVariant: ['tabular-nums'] },
    strong: { fontWeight: '700' },
    warn: { fontSize: fontSize.xs, color: colors.expense, marginTop: 2 },
    section: { ...T.sectionHeader, color: colors.textSecondary, marginTop: spacing.sm, marginBottom: spacing.sm },
    sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    sectionValue: { fontSize: fontSize.xs, color: colors.textSecondary },
    listCard: { backgroundColor: colors.card, borderRadius: radius.lg, marginBottom: spacing.md },
    mRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: 11 },
    mRowSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    mName: { fontSize: fontSize.md, color: colors.text },
    mStatus: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
    mAmount: { fontSize: fontSize.md, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
    mAdd: { flex: 1, fontSize: fontSize.sm, color: colors.primary, fontWeight: '600' },
    empty: { alignItems: 'center', paddingTop: spacing.xl, gap: spacing.sm },
    emptyTitle: { fontSize: fontSize.lg, fontWeight: '700', color: colors.textSecondary },
    emptyHint: { fontSize: fontSize.sm, color: colors.textTertiary },
    createBtn: { marginTop: spacing.md, backgroundColor: colors.primary, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.round },
    createBtnText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
    overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center' },
    modalBox: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg, width: 360, maxWidth: '92%' },
    modalTitle: { ...T.headline, color: colors.text, textAlign: 'center', marginBottom: spacing.md },
    modalLabel: { fontSize: fontSize.sm, fontWeight: '600', color: colors.textSecondary, marginTop: spacing.sm, marginBottom: 6 },
    modalInput: { backgroundColor: colors.cardAlt, color: colors.text, fontSize: fontSize.md, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 10 },
    modalHint: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 6, lineHeight: 16 },
    modalSave: { marginTop: spacing.lg, backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.sm + 2, alignItems: 'center' },
    modalSaveText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
    fab: {
      position: 'absolute', right: spacing.lg, bottom: spacing.xl, width: 56, height: 56, borderRadius: 28,
      backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
      shadowColor: colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.5, shadowRadius: 8, elevation: 8,
    },
  });
}
