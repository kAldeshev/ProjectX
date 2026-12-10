import React, { useMemo, useState } from 'react';
import { View, TextInput, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { RootStackParamList, BudgetPeriod } from '../types';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { getExpenseCategories, getIncomeCategories, getCategoryById } from '../data/categories';
import { Category } from '../types';
import { CategoryIcon } from '../components/CategoryIcon';
import { fontSize, spacing, radius, type as T } from '../theme';
import { tr } from '../i18n';
import { useColors, ColorPalette } from '../theme/ThemeContext';

type RouteProps = RouteProp<RootStackParamList, 'EditBudget'>;

const PERIODS: { value: BudgetPeriod; label: string }[] = [
  { value: 'monthly', label: 'Месяц' },
  { value: 'yearly', label: 'Год' },
];

export function AddBudgetScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation();
  const route = useRoute<RouteProps>();
  const budgets = useBudgetsStore(s => s.budgets);
  const addBudget = useBudgetsStore(s => s.add);
  const updateBudget = useBudgetsStore(s => s.update);
  const removeBudget = useBudgetsStore(s => s.remove);

  const editId = (route.params as any)?.budgetId as string | undefined;
  const existing = editId ? budgets.find(b => b.id === editId) : undefined;

  const usedCategoryIds = budgets
    .filter(b => b.id !== editId)
    .map(b => b.categoryId);

  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? '');
  const [kind, setKind] = useState<'expense' | 'income'>(
    existing && getCategoryById(existing.categoryId)?.type === 'income' ? 'income' : 'expense',
  );
  /** Every category of the kind, the user's own included, each parent followed by its subcategories. */
  const categoryRows = useMemo(() => {
    const all = kind === 'income' ? getIncomeCategories() : getExpenseCategories();
    const ids = new Set(all.map(c => c.id));
    const parents = all.filter(c => !c.parentId || !ids.has(c.parentId));
    const rows: { cat: Category; sub: boolean }[] = [];
    for (const p of parents) {
      rows.push({ cat: p, sub: false });
      for (const c of all.filter(x => x.parentId === p.id)) rows.push({ cat: c, sub: true });
    }
    return rows;
  }, [kind]);
  const [limitStr, setLimitStr] = useState(existing ? String(existing.limit) : '');
  const [period, setPeriod] = useState<BudgetPeriod>(existing?.period ?? 'monthly');
  const [rollover, setRollover] = useState(existing?.rollover ?? false);
  const [mandatory, setMandatory] = useState(existing?.mandatory ?? false);
  const [dueDayStr, setDueDayStr] = useState(existing?.dueDay ? String(existing.dueDay) : '');
  const dueDay = Math.min(31, Math.max(0, parseInt(dueDayStr, 10) || 0));

  const selectedCategory = categoryId ? getCategoryById(categoryId) : undefined;
  const isValid = categoryId !== '' && parseFloat(limitStr) > 0;

  function handleSave() {
    if (!isValid) {
      Alert.alert(tr('Ошибка'), tr('Выберите категорию и укажите лимит'));
      return;
    }
    const data = {
      categoryId,
      limit: parseFloat(limitStr),
      period,
      rollover,
      // A mandatory payment is monthly: its limit is the amount, due on the given day.
      mandatory: kind === 'expense' && mandatory && period === 'monthly',
      dueDay: kind === 'expense' && mandatory && period === 'monthly' && dueDay >= 1 ? dueDay : undefined,
      // A budget saved in the app has one amount for every month: a plan by months is replaced.
      months: undefined,
    };
    if (existing) updateBudget(editId!, data);
    else addBudget(data);
    navigation.goBack();
  }

  function handleDelete() {
    Alert.alert(tr('Удалить бюджет?'), '', [
      { text: tr('Отмена'), style: 'cancel' },
      { text: tr('Удалить'), style: 'destructive', onPress: () => { removeBudget(editId!); navigation.goBack(); } },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <MaterialIcons name="close" size={24} color={colors.textSecondary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{existing ? tr('Редактировать') : tr('Новый бюджет')}</Text>
        {existing ? (
          <TouchableOpacity onPress={handleDelete} style={styles.headerBtn}>
            <MaterialIcons name="delete-outline" size={24} color={colors.expense} />
          </TouchableOpacity>
        ) : <View style={styles.headerBtn} />}
      </View>

      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Kind: a spending limit or an income plan */}
        <View style={styles.field}>
          <View style={styles.periodRow}>
            {(['expense', 'income'] as const).map(k => (
              <TouchableOpacity
                key={k}
                style={[styles.periodBtn, kind === k && { backgroundColor: colors.primaryBg, borderColor: k === 'income' ? colors.income : colors.expense }]}
                onPress={() => { if (kind !== k) { setKind(k); setCategoryId(''); } }}
              >
                <Text style={[styles.periodText, kind === k && { color: k === 'income' ? colors.income : colors.expense }]}>
                  {k === 'income' ? tr('Доход') : tr('Расход')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {kind === 'income' && (
            <Text style={[styles.toggleDesc, { maxWidth: '100%', marginTop: spacing.sm }]}>
              {tr('План дохода: сколько должно поступить по категории за период. Не входит в лимит расходов.')}
            </Text>
          )}
        </View>

        {/* Category: a list with subcategories under their parents */}
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>{tr('Категория')}</Text>
          <View style={styles.catList}>
            {categoryRows.map(({ cat, sub }, i) => {
              const disabled = usedCategoryIds.includes(cat.id);
              const selected = categoryId === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={[
                    styles.catRow,
                    sub && styles.catRowSub,
                    i < categoryRows.length - 1 && styles.catRowSep,
                    selected && { backgroundColor: `${cat.color}22` },
                    disabled && styles.catDisabled,
                  ]}
                  onPress={() => !disabled && setCategoryId(cat.id)}
                  disabled={disabled}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled }}
                >
                  <CategoryIcon icon={cat.icon} color={disabled ? colors.textTertiary : cat.color} size="sm" />
                  <Text style={[styles.catRowText, sub && styles.catRowTextSub, selected && { color: cat.color, fontWeight: '600' }]} numberOfLines={1}>
                    {cat.name}
                  </Text>
                  {disabled ? (
                    <Text style={styles.catRowHint}>{tr('уже есть')}</Text>
                  ) : selected ? (
                    <MaterialIcons name="check" size={20} color={cat.color} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
          {!!categoryRows.length && (
            <Text style={[styles.toggleDesc, { maxWidth: '100%', marginTop: spacing.sm }]}>
              {tr('Бюджет на категорию учитывает и её подкатегории.')}
            </Text>
          )}
        </View>

        {/* Limit */}
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>{kind === 'income' ? tr('Ожидаемая сумма') : tr('Лимит')}</Text>
          <TextInput
            style={styles.input}
            value={limitStr}
            onChangeText={setLimitStr}
            keyboardType="decimal-pad"
            placeholder={tr('Введите сумму...')}
            placeholderTextColor={colors.textTertiary}
          />
          {!!existing?.months && Object.keys(existing.months).length > 0 && (
            <Text style={{ fontSize: 12, color: colors.warning, marginTop: 6 }}>
              {tr('Для этой категории загружен план по месяцам из Excel. После сохранения здесь сумма станет одной для всех месяцев.')}
            </Text>
          )}
        </View>

        {/* Period */}
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>{tr('Период')}</Text>
          <View style={styles.periodRow}>
            {PERIODS.map(p => (
              <TouchableOpacity
                key={p.value}
                style={[styles.periodBtn, period === p.value && { backgroundColor: colors.primaryBg, borderColor: colors.primary }]}
                onPress={() => setPeriod(p.value)}
              >
                <Text style={[styles.periodText, period === p.value && { color: colors.primary }]}>{tr(p.label)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Mandatory payment */}
        {period === 'monthly' && kind === 'expense' && (
          <>
            <TouchableOpacity style={styles.toggleRow} onPress={() => setMandatory(v => !v)}>
              <View style={{ flex: 1, paddingRight: spacing.md }}>
                <Text style={styles.toggleLabel}>{tr('Обязательный платёж')}</Text>
                <Text style={styles.toggleDesc}>{tr('Аренда, кредит, связь: лимит — это сумма платежа. Учитывается в «Свободно до дохода» и прогнозе')}</Text>
              </View>
              <View style={[styles.toggle, mandatory && { backgroundColor: colors.primary }]}>
                <View style={[styles.toggleThumb, mandatory && styles.toggleThumbOn]} />
              </View>
            </TouchableOpacity>
            {mandatory && (
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>{tr('День оплаты (число месяца)')}</Text>
                <TextInput
                  style={styles.input}
                  value={dueDayStr}
                  onChangeText={v => setDueDayStr(v.replace(/[^0-9]/g, '').slice(0, 2))}
                  keyboardType="number-pad"
                  placeholder={tr('Например, 5. Пусто — до конца месяца')}
                  placeholderTextColor={colors.textTertiary}
                />
              </View>
            )}
          </>
        )}

        {/* Rollover */}
        <TouchableOpacity style={styles.toggleRow} onPress={() => setRollover(v => !v)}>
          <View style={{ flex: 1, paddingRight: spacing.md }}>
            <Text style={styles.toggleLabel}>{tr('Переносить остаток')}</Text>
            <Text style={styles.toggleDesc}>{tr('Неизрасходованный бюджет переходит на следующий период')}</Text>
          </View>
          <View style={[styles.toggle, rollover && { backgroundColor: colors.primary }]}>
            <View style={[styles.toggleThumb, rollover && styles.toggleThumbOn]} />
          </View>
        </TouchableOpacity>

        <View style={{ height: spacing.xxl }} />
      </ScrollView>

      <TouchableOpacity
        style={[styles.saveBtn, {
          backgroundColor: isValid
            ? (selectedCategory?.color ?? colors.primary)
            : colors.card,
        }]}
        onPress={handleSave}
        disabled={!isValid}
      >
        <Text style={[styles.saveBtnText, { color: isValid ? colors.white : colors.textTertiary }]}>
          {existing ? tr('Сохранить') : tr('Создать бюджет')}
        </Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...T.headline, color: colors.text },
  scroll: { flex: 1, paddingHorizontal: spacing.lg },
  field: { marginBottom: spacing.lg },
  fieldLabel: { fontSize: fontSize.sm, fontWeight: '600', color: colors.textSecondary, marginBottom: spacing.sm },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  catItem: {
    width: '22%',
    alignItems: 'center',
    gap: 4,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.card,
  },
  catDisabled: { opacity: 0.4 },
  catList: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: 10 },
  catRowSub: { paddingLeft: spacing.md + 28 },
  catRowSep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  catRowText: { flex: 1, fontSize: fontSize.md, color: colors.text },
  catRowTextSub: { fontSize: fontSize.sm, color: colors.textSecondary },
  catRowHint: { fontSize: fontSize.xs, color: colors.textTertiary },
  catLabel: { fontSize: 10, color: colors.textTertiary, textAlign: 'center' },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing.md,
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '600',
  },
  periodRow: { flexDirection: 'row', gap: spacing.sm },
  periodBtn: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  periodText: { fontSize: fontSize.sm, fontWeight: '600', color: colors.textSecondary },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  toggleLabel: { fontSize: fontSize.md, color: colors.text },
  toggleDesc: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2, maxWidth: '90%' },
  toggle: {
    width: 44,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.border,
    padding: 2,
    flexShrink: 0,
  },
  toggleThumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.white },
  toggleThumbOn: { transform: [{ translateX: 20 }] },
  saveBtn: {
    margin: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    alignItems: 'center',
  },
  saveBtnText: { fontSize: fontSize.lg, fontWeight: '700' },
});
}
