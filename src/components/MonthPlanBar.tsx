import React, { useMemo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet, Modal, ScrollView } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useSettingsStore } from '../store/useSettingsStore';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { monthOverview } from '../utils/planning';
import { formatAmount } from '../utils/formatters';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { tr, localeTag } from '../i18n';
import { haptic } from '../utils/haptics';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const fmtDate = (d: Date) => d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'long' });

/**
 * The strip on the Операции screen: how much of the month's limit is left and how much is
 * free to spend until the next income. A tap opens the details and the month's forecast.
 */
export function MonthPlanBar() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const settings = useSettingsStore(s => s.settings);
  const updateSettings = useSettingsStore(s => s.update);
  const budgets = useBudgetsStore(s => s.budgets);
  const transactions = useTransactionsStore(s => s.transactions);
  const accounts = useAccountsStore(s => s.accounts);
  const cats = useCategoriesStore(s => s.customCategories);
  const [open, setOpen] = useState(false);

  const o = useMemo(
    () => monthOverview(settings, budgets, transactions, accounts),
    [settings, budgets, transactions, accounts, cats],
  );
  const money = (n: number) => formatAmount(n, settings);

  // Nothing to show yet: a gentle pointer to where the limit and income date are set.
  if (o.limit <= 0 && !o.nextIncome) {
    return (
      <TouchableOpacity style={styles.setup} onPress={() => navigation.navigate('Budgets')} activeOpacity={0.7}>
        <MaterialIcons name="flag" size={18} color={colors.primary} />
        <Text style={styles.setupText}>{tr('Задайте лимит и дату дохода — покажем, сколько можно тратить')}</Text>
        <MaterialIcons name="chevron-right" size={20} color={colors.textTertiary} />
      </TouchableOpacity>
    );
  }

  const used = o.limit > 0 ? Math.min(Math.max(o.spent / o.limit, 0), 1) : 0;
  const barColor = used >= 1 ? colors.expense : used >= 0.8 ? colors.warning : colors.success;
  const untilLabel = o.nextIncome ? tr('до {v0}', { v0: fmtDate(o.nextIncome) }) : tr('до конца месяца');

  return (
    <>
      <TouchableOpacity style={styles.card} onPress={() => { haptic.selection(); setOpen(true); }} activeOpacity={0.8}
        accessibilityRole="button" accessibilityLabel={tr('Подробнее о лимите и свободных деньгах')}>
        <View style={styles.row}>
          <Text style={styles.label}>{tr('Свободно')} {untilLabel}</Text>
          <Text style={[styles.value, { color: o.freeUntilIncome < 0 ? colors.expense : colors.text }]}>{money(o.freeUntilIncome)}</Text>
        </View>
        {o.limit > 0 && (
          <>
            <View style={styles.barBg}>
              <View style={[styles.barFill, { width: `${used * 100}%` as any, backgroundColor: barColor }]} />
            </View>
            <Text style={styles.sub}>
              {o.limitLeft >= 0 ? tr('Осталось лимита {v0} из {v1}', { v0: money(o.limitLeft), v1: money(o.limit) }) : tr('Лимит превышен на {v0}', { v0: money(-o.limitLeft) })}
            </Text>
          </>
        )}
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setOpen(false)}>
          <View style={styles.sheet} onStartShouldSetResponder={() => true}>
            <View style={styles.grabber} />
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.sheetTitle}>{tr('Деньги на месяц')}</Text>

              <Text style={styles.section}>{tr('Свободно')} {untilLabel}</Text>
              <View style={styles.box}>
                <Line label={tr('На счетах (наличные и карты)')} value={money(o.liquid)} styles={styles} />
                <Line label={tr('Предстоящие обязательные платежи')} value={`− ${money(o.upcomingTotal)}`} styles={styles} />
                <Line label={tr('Свободно')} value={money(o.freeUntilIncome)} strong color={o.freeUntilIncome < 0 ? colors.expense : colors.income} styles={styles} />
                <Line label={tr('В день ({daysUntil} дн.)', { daysUntil: o.daysUntil })} value={`≈ ${money(Math.max(0, o.perDay))}`} styles={styles} last />
              </View>

              {o.upcoming.length > 0 && (
                <>
                  <Text style={styles.section}>{tr('Обязательные платежи')} {untilLabel}</Text>
                  <View style={styles.box}>
                    {o.upcoming.map((p, i) => (
                      <Line key={`${p.category.id}_${p.date.toISOString()}`}
                        label={`${p.name} · ${p.overdue ? tr('просрочен') : fmtDate(p.date)}`}
                        value={money(p.amount)} color={p.overdue ? colors.expense : undefined}
                        styles={styles} last={i === o.upcoming.length - 1} />
                    ))}
                  </View>
                </>
              )}

              {o.limit > 0 && (
                <>
                  <Text style={styles.section}>{tr('Лимит месяца')}</Text>
                  <View style={styles.box}>
                    <Line label={tr('Общий лимит')} value={money(o.limit)} styles={styles} />
                    <Line label={tr('Потрачено в этом месяце')} value={money(o.spent)} styles={styles} />
                    <Line label={tr('Осталось')} value={money(o.limitLeft)} strong color={o.limitLeft < 0 ? colors.expense : colors.income} styles={styles} last />
                  </View>
                </>
              )}

              <Text style={styles.section}>{tr('Прогноз на конец месяца')}</Text>
              <Text style={styles.note}>{tr('Остаток на счетах считать до:')}</Text>
              <View style={styles.forecastChips}>
                {([['monthEnd', tr('конца месяца')], ['income', tr('дохода после конца месяца')], ['day', tr('дня следующего месяца')]] as const).map(([k, label]) => {
                  const active = (settings.forecastTo ?? 'monthEnd') === k;
                  return (
                    <TouchableOpacity key={k} style={[styles.fChip, active && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                      onPress={() => updateSettings({ forecastTo: k })}>
                      <Text style={[styles.fChipText, active && { color: colors.white, fontWeight: '600' }]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {settings.forecastTo === 'day' && (
                <View style={styles.dayStepper}>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Уменьшить')} hitSlop={8} onPress={() => updateSettings({ forecastDay: Math.max(1, (settings.forecastDay ?? 10) - 1) })}>
                    <MaterialIcons name="remove-circle-outline" size={24} color={colors.primary} />
                  </TouchableOpacity>
                  <Text style={styles.fChipText}>{tr('{d}-е число следующего месяца', { d: settings.forecastDay ?? 10 })}</Text>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Увеличить')} hitSlop={8} onPress={() => updateSettings({ forecastDay: Math.min(28, (settings.forecastDay ?? 10) + 1) })}>
                    <MaterialIcons name="add-circle-outline" size={24} color={colors.primary} />
                  </TouchableOpacity>
                </View>
              )}
              {settings.forecastTo === 'income' && !settings.incomeDays?.length && (
                <Text style={styles.note}>{tr('Укажите дни получения дохода в «Бюджет / Лимит» — пока прогноз считается до конца месяца.')}</Text>
              )}
              <View style={styles.box}>
                <Line label={tr('Расходы за месяц составят')} value={`≈ ${money(o.forecast.spend)}`} styles={styles} />
                {o.limit > 0 && (
                  <Line label={o.forecast.limitLeft >= 0 ? tr('Останется от лимита') : tr('Превышение лимита')}
                    value={`≈ ${money(Math.abs(o.forecast.limitLeft))}`} color={o.forecast.limitLeft < 0 ? colors.expense : colors.income} styles={styles} />
                )}
                <Line label={o.forecast.until.getDate() === new Date(o.forecast.until.getFullYear(), o.forecast.until.getMonth() + 1, 0).getDate() && o.forecast.until.getMonth() === new Date().getMonth()
                    ? tr('На счетах к концу месяца')
                    : tr('На счетах к {date}', { date: o.forecast.until.toLocaleDateString(localeTag(), { day: 'numeric', month: 'long' }) })}
                  value={`≈ ${money(o.forecast.balance)}`} strong
                  color={o.forecast.balance < 0 ? colors.expense : undefined} styles={styles} last />
              </View>
              <Text style={styles.note}>
                {tr('Прогноз продолжает нынешний темп повседневных трат до конца месяца и вычитает оставшиеся обязательные платежи')}
                ({money(o.forecast.remainingMandatory)}).
                {o.forecast.expectedIncome > 0
                  ? tr(' Добавлен ожидаемый доход {v0}.', { v0: money(o.forecast.expectedIncome) })
                  : settings.incomeDays?.length ? tr(' Укажите сумму дохода в «Бюджет / Лимит», чтобы учесть зарплату.') : ''}
              </Text>

              <TouchableOpacity style={styles.link} onPress={() => { setOpen(false); navigation.navigate('Budgets'); }}>
                <Text style={styles.linkText}>{tr('Настроить лимит, доход и обязательные платежи')}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

function Line({ label, value, strong, color, last, styles }: {
  label: string; value: string; strong?: boolean; color?: string; last?: boolean; styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={[styles.line, !last && styles.lineSep]}>
      <Text style={[styles.lineLabel, strong && styles.strong]} numberOfLines={2}>{label}</Text>
      <Text style={[styles.lineValue, strong && styles.strong, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    card: { marginHorizontal: spacing.md, marginTop: spacing.sm, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, gap: 6 },
    row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
    label: { ...T.subhead, color: colors.textSecondary },
    value: { ...T.headline, fontVariant: ['tabular-nums'] },
    barBg: { height: 6, backgroundColor: colors.fill, borderRadius: radius.round, overflow: 'hidden' },
    barFill: { height: '100%', borderRadius: radius.round },
    sub: { fontSize: fontSize.xs, color: colors.textSecondary },
    setup: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.md, marginTop: spacing.sm, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
    setupText: { flex: 1, fontSize: fontSize.sm, color: colors.text },
    overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg, paddingTop: spacing.sm, maxHeight: '88%' },
    grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.fill, marginBottom: spacing.md },
    sheetTitle: { ...T.title3, color: colors.text, marginBottom: spacing.sm },
    section: { ...T.sectionHeader, color: colors.textSecondary, marginTop: spacing.md, marginBottom: 6 },
    box: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: spacing.md },
    line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, gap: spacing.md },
    lineSep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    lineLabel: { flex: 1, ...T.subhead, color: colors.text },
    lineValue: { ...T.subhead, color: colors.text, fontVariant: ['tabular-nums'] },
    strong: { fontWeight: '700' },
    note: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: spacing.sm, lineHeight: 16 },
    forecastChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs, marginBottom: spacing.sm },
    fChip: { paddingHorizontal: spacing.sm, paddingVertical: 5, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    fChipText: { fontSize: fontSize.xs, color: colors.textSecondary },
    dayStepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm },
    link: { alignItems: 'center', paddingVertical: spacing.md, marginTop: spacing.sm },
    linkText: { ...T.subhead, color: colors.primary, fontWeight: '600' },
  });
}
