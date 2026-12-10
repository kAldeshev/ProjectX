import React, { useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { TransactionItem } from '../components/TransactionItem';
import { AccountCard } from '../components/AccountCard';
import { fontSize, spacing, radius, shadow } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { tr } from '../i18n';
import { formatMonthYear } from '../utils/dateUtils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function HomeScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const [currentMonth] = useState(new Date());

  const accounts = useAccountsStore(s => s.accounts);
  const getTotalBalance = useAccountsStore(s => s.getTotalBalance);
  const getMonthSummary = useTransactionsStore(s => s.getMonthSummary);
  const getRecent = useTransactionsStore(s => s.getRecentTransactions);
  const settings = useSettingsStore(s => s.settings);

  const summary = getMonthSummary(currentMonth);
  const recent = getRecent(5);
  const totalBalance = getTotalBalance();

  const hour = new Date().getHours();
  const greeting = hour < 12 ? tr('Доброе утро') : hour < 17 ? tr('Добрый день') : tr('Добрый вечер');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>{greeting}</Text>
            <Text style={styles.monthLabel}>{formatMonthYear(currentMonth)}</Text>
          </View>
          <TouchableOpacity style={styles.iconBtn}>
            <MaterialIcons name="notifications-none" size={24} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Balance Card */}
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>{tr('Общий баланс')}</Text>
          <Text style={styles.balanceAmount}>
            {formatAmount(totalBalance, settings)}
          </Text>
          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}>
              <View style={[styles.summaryDot, { backgroundColor: colors.income }]} />
              <View>
                <Text style={styles.summaryLabel}>{tr('Доход')}</Text>
                <Text style={[styles.summaryAmount, { color: colors.income }]}>
                  +{formatAmount(summary.income, settings)}
                </Text>
              </View>
            </View>
            <View style={styles.divider} />
            <View style={styles.summaryItem}>
              <View style={[styles.summaryDot, { backgroundColor: colors.expense }]} />
              <View>
                <Text style={styles.summaryLabel}>{tr('Расход')}</Text>
                <Text style={[styles.summaryAmount, { color: colors.expense }]}>
                  -{formatAmount(summary.expense, settings)}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Quick Actions */}
        <View style={styles.quickActions}>
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.expenseBg }]}
            onPress={() => navigation.navigate('AddTransaction', { type: 'expense' })}
          >
            <MaterialIcons name="remove" size={20} color={colors.expense} />
            <Text style={[styles.actionLabel, { color: colors.expense }]}>{tr('Расход')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.incomeBg }]}
            onPress={() => navigation.navigate('AddTransaction', { type: 'income' })}
          >
            <MaterialIcons name="add" size={20} color={colors.income} />
            <Text style={[styles.actionLabel, { color: colors.income }]}>{tr('Доход')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.transferBg }]}
            onPress={() => navigation.navigate('AddTransaction', { type: 'transfer' })}
          >
            <MaterialIcons name="swap-horiz" size={20} color={colors.transfer} />
            <Text style={[styles.actionLabel, { color: colors.transfer }]}>{tr('Перевод')}</Text>
          </TouchableOpacity>
        </View>

        {/* Accounts */}
        {accounts.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{tr('Счета')}</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.accountsScroll}>
              {accounts.map(acc => (
                <AccountCard key={acc.id} account={acc} />
              ))}
            </ScrollView>
          </View>
        )}

        {/* Recent Transactions */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{tr('Последние')}</Text>
            <TouchableOpacity onPress={() => {}}>
              <Text style={styles.seeAll}>{tr('Все')}</Text>
            </TouchableOpacity>
          </View>
          {recent.length === 0 ? (
            <View style={styles.emptyBox}>
              <MaterialIcons name="receipt-long" size={40} color={colors.textTertiary} />
              <Text style={styles.emptyText}>{tr('Нет транзакций')}</Text>
              <Text style={styles.emptyHint}>{tr('Добавьте первую транзакцию')}</Text>
            </View>
          ) : (
            <View style={styles.transactionsList}>
              {recent.map((t, i) => (
                <React.Fragment key={t.id}>
                  <TransactionItem
                    transaction={t}
                    onPress={() => navigation.navigate('EditTransaction', { transactionId: t.id })}
                  />
                  {i < recent.length - 1 && <View style={styles.separator} />}
                </React.Fragment>
              ))}
            </View>
          )}
        </View>

        <View style={{ height: spacing.xxl }} />
      </ScrollView>

      {/* FAB */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => navigation.navigate('AddTransaction')}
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
  scroll: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  greeting: { fontSize: fontSize.sm, color: colors.textSecondary },
  monthLabel: { fontSize: fontSize.xl, fontWeight: '700', color: colors.text },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  balanceCard: {
    marginHorizontal: spacing.lg,
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: spacing.lg,
    ...shadow.md,
  },
  balanceLabel: { fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: 4 },
  balanceAmount: {
    fontSize: fontSize.h1,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.lg,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  summaryDot: { width: 8, height: 8, borderRadius: 4 },
  summaryLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
  summaryAmount: { fontSize: fontSize.sm, fontWeight: '600' },
  divider: { width: 1, height: 32, backgroundColor: colors.border, marginHorizontal: spacing.md },
  quickActions: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.lg,
  },
  actionLabel: { fontSize: fontSize.sm, fontWeight: '600' },
  section: { marginTop: spacing.lg },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  sectionTitle: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
  seeAll: { fontSize: fontSize.sm, color: colors.primary },
  accountsScroll: { paddingLeft: spacing.lg },
  transactionsList: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    marginHorizontal: spacing.lg,
    overflow: 'hidden',
  },
  separator: { height: 1, backgroundColor: colors.border, marginHorizontal: spacing.md },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    marginHorizontal: spacing.lg,
  },
  emptyText: { fontSize: fontSize.lg, fontWeight: '600', color: colors.textSecondary, marginTop: spacing.md },
  emptyHint: { fontSize: fontSize.sm, color: colors.textTertiary, marginTop: 4 },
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
    ...shadow.lg,
  },
});
}


