import React, { useMemo } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { CategoryIcon } from '../components/CategoryIcon';
import { Group, Row, SettingsHeader } from '../components/SettingsList';
import { useSettingsStore } from '../store/useSettingsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { getCategoryById } from '../data/categories';
import { Candidate, PERIOD_TEXT, subscriptionCandidates, subscriptionStates, subscriptionTotals, SubscriptionState } from '../utils/subscriptions';
import { applySubscriptionReminders, requestReminderPermission } from '../utils/reminders';
import { withSymbol } from '../utils/currency';
import { formatAmount } from '../utils/formatters';
import { haptic } from '../utils/haptics';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { tr, localeTag } from '../i18n';

const day = (d: Date) => d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'long' });

/** The confirmed subscriptions with their totals, and regular expenses that may be ones. */
export function SubscriptionsScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const settings = useSettingsStore(s => s.settings);
  const update = useSettingsStore(s => s.update);
  const transactions = useTransactionsStore(s => s.transactions);
  const cats = useCategoriesStore(s => s.customCategories);
  const states = useMemo(() => subscriptionStates(transactions, settings), [transactions, settings]);
  const candidates = useMemo(() => subscriptionCandidates(transactions, settings), [transactions, settings, cats]);
  const totals = subscriptionTotals(states);
  const rejected = settings.subscriptionsRejected ?? [];
  const money = (n: number, currency?: string) => {
    const s = withSymbol(settings, currency);
    return formatAmount(n, { ...s, showCents: s.showCents || (!!currency && !Number.isInteger(n)) });
  };

  const confirm = (c: Candidate) => {
    haptic.success();
    update({ subscriptions: [...(settings.subscriptions ?? []), { key: c.key, name: c.name, period: c.period }] });
    applySubscriptionReminders().catch(() => {});
  };
  const reject = (key: string) => {
    update({
      subscriptions: (settings.subscriptions ?? []).filter(x => x.key !== key),
      subscriptionsRejected: [...rejected.filter(k => k !== key), key],
    });
    applySubscriptionReminders().catch(() => {});
  };
  const open = (s: SubscriptionState) => Alert.alert(s.name, tr('Убрать из подписок? Операции останутся.'), [
    { text: tr('Отмена'), style: 'cancel' },
    { text: tr('Убрать'), style: 'destructive', onPress: () => reject(s.key) },
  ]);
  const toggleReminders = async (v: boolean) => {
    if (v && !(await requestReminderPermission())) {
      Alert.alert(tr('Уведомления запрещены'), tr('Разрешите уведомления для MoneyDaily в настройках телефона.'));
      return;
    }
    update({ subscriptionReminders: v });
    applySubscriptionReminders().catch(() => {});
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Подписки')} colors={colors} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }}>
        {states.length > 0 && (
          <View style={styles.totals}>
            <View style={styles.total}>
              <Text style={styles.totalLabel}>{tr('В месяц')}</Text>
              <Text style={styles.totalValue}>{money(totals.month)}</Text>
            </View>
            <View style={styles.total}>
              <Text style={styles.totalLabel}>{tr('В год')}</Text>
              <Text style={styles.totalValue}>{money(totals.year)}</Text>
            </View>
          </View>
        )}

        {states.length > 0 && (
          <View style={styles.card}>
            {states.map((s, i) => {
              const cat = s.categoryId ? getCategoryById(s.categoryId) : undefined;
              return (
                <TouchableOpacity key={s.key} style={[styles.row, i === states.length - 1 && styles.last]} onPress={() => open(s)} accessibilityRole="button">
                  <CategoryIcon icon={cat?.icon ?? 'autorenew'} color={s.stopped ? colors.textTertiary : cat?.color ?? colors.primary} size="sm" />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.name, s.stopped && { color: colors.textSecondary }]} numberOfLines={1}>{s.name}</Text>
                    <Text style={styles.sub}>
                      {s.stopped
                        ? (s.last ? tr('Нет списаний с {date}', { date: day(s.last) }) : tr('Операций нет'))
                        : tr('Следующее списание: {date}', { date: day(s.next!) })}
                    </Text>
                    {!s.stopped && s.before !== undefined && (
                      <Text style={[styles.sub, { color: colors.expense }]}>{tr('Подорожала: было {amount}', { amount: money(s.before, s.currency) })}</Text>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.amount, s.stopped && { color: colors.textTertiary }]}>{money(s.amount, s.currency)}</Text>
                    <Text style={styles.sub}>{tr(PERIOD_TEXT[s.period])}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {candidates.length > 0 && (
          <>
            <Text style={styles.section}>{tr('Похоже на подписку?')}</Text>
            <View style={styles.card}>
              {candidates.map((c, i) => {
                const cat = getCategoryById(c.categoryId);
                return (
                  <View key={c.key} style={[styles.row, i === candidates.length - 1 && styles.last]}>
                    <CategoryIcon icon={cat?.icon ?? 'autorenew'} color={cat?.color ?? colors.primary} size="sm" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>{c.name}</Text>
                      <Text style={styles.sub}>{money(c.amount, c.currency)} · {tr(PERIOD_TEXT[c.period])}</Text>
                    </View>
                    <TouchableOpacity style={styles.no} onPress={() => reject(c.key)} accessibilityRole="button">
                      <Text style={styles.noText}>{tr('Не подписка')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.yes} onPress={() => confirm(c)} accessibilityRole="button">
                      <Text style={styles.yesText}>{tr('Да')}</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          </>
        )}

        {states.length === 0 && candidates.length === 0 && (
          <View style={styles.empty}>
            <MaterialIcons name="autorenew" size={56} color={colors.textTertiary} />
            <Text style={styles.emptyTitle}>{tr('Подписок пока нет')}</Text>
            <Text style={styles.emptyText}>{tr('Приложение предложит сюда расходы, которые повторяются через равное время: например, три месяца подряд с одинаковой заметкой.')}</Text>
          </View>
        )}
        <Text style={styles.how}>{tr('Чтобы добавить подписку самим, откройте операцию, нажмите «Это подписка», выберите период и сохраните.')}</Text>

        {(states.length > 0 && Platform.OS !== 'web') || rejected.length > 0 ? (
          <Group colors={colors}>
            {states.length > 0 && Platform.OS !== 'web' && (
              <Row icon="notifications" tint="#FF453A" label={tr('Напоминать за день до списания')} toggle={!!settings.subscriptionReminders}
                onToggle={toggleReminders} colors={colors} last={!rejected.length} />
            )}
            {rejected.length > 0 && (
              <Row icon="visibility" tint="#8E8E93" label={tr('Показать скрытые снова')} value={String(rejected.length)}
                onPress={() => update({ subscriptionsRejected: [] })} colors={colors} last />
            )}
          </Group>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    totals: { flexDirection: 'row', gap: spacing.md, marginHorizontal: spacing.md, marginTop: spacing.sm },
    total: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
    totalLabel: { ...T.footnote, color: colors.textSecondary },
    totalValue: { ...T.title3, color: colors.text, marginTop: 2, fontVariant: ['tabular-nums'] },
    card: { marginHorizontal: spacing.md, marginTop: spacing.md, backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: spacing.md },
    section: { ...T.sectionHeader, color: colors.textSecondary, marginTop: spacing.lg, marginBottom: -spacing.sm, paddingHorizontal: spacing.lg + 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingVertical: spacing.sm + 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    last: { borderBottomWidth: 0 },
    name: { ...T.body, color: colors.text },
    sub: { ...T.footnote, color: colors.textSecondary, marginTop: 1 },
    amount: { ...T.body, color: colors.text, fontWeight: '600', fontVariant: ['tabular-nums'] },
    yes: { backgroundColor: colors.primary, borderRadius: radius.round, paddingHorizontal: spacing.md, paddingVertical: 8 },
    yesText: { color: colors.white, fontWeight: '700', fontSize: fontSize.sm },
    no: { backgroundColor: colors.cardAlt, borderRadius: radius.round, paddingHorizontal: spacing.md, paddingVertical: 8 },
    noText: { color: colors.textSecondary, fontWeight: '600', fontSize: fontSize.sm },
    how: { ...T.footnote, color: colors.textSecondary, marginHorizontal: spacing.lg + 4, marginVertical: spacing.md },
    empty: { alignItems: 'center', padding: spacing.xl, gap: spacing.sm, marginTop: spacing.xl },
    emptyTitle: { ...T.headline, color: colors.text },
    emptyText: { ...T.subhead, color: colors.textSecondary, textAlign: 'center' },
  });
}
