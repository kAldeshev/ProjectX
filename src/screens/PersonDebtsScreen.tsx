import React, { useMemo } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { SettingsHeader } from '../components/SettingsList';
import { TransactionItem } from '../components/TransactionItem';
import { debtsByPerson, personKey, personOperations } from '../utils/debts';
import { formatAmount } from '../utils/formatters';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, type as T } from '../theme';
import { tr } from '../i18n';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** One person's debt: who owes whom and every operation behind it. */
export function PersonDebtsScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const { person } = useRoute<RouteProp<RootStackParamList, 'PersonDebts'>>().params;
  const transactions = useTransactionsStore(s => s.transactions);
  const accounts = useAccountsStore(s => s.accounts);
  const settings = useSettingsStore(s => s.settings);

  const ops = useMemo(() => personOperations(transactions, accounts, person), [transactions, accounts, person]);
  // An empty name is the «Без имени» row: opening balances and operations saved without a person.
  const row = useMemo(
    () => debtsByPerson(transactions, accounts).find(d => personKey(d.person) === personKey(person)),
    [transactions, accounts, person],
  );
  const balance = row?.balance ?? 0;
  const unnamed = !person;
  const settled = Math.abs(balance) < 0.5;
  const title = person || tr('Без имени');

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={title} colors={colors} />
      <View style={styles.summary}>
        <Text style={styles.summaryLabel}>{settled ? tr('Долг закрыт') : unnamed ? tr('Не распределено по людям') : balance > 0 ? tr('{person} должен вам', { person: title }) : tr('Вы должны: {person}', { person: title })}</Text>
        {!settled && (
          <Text style={[styles.summaryValue, { color: balance > 0 ? colors.asset : colors.liability }]}>
            {formatAmount(Math.abs(balance), settings)}
          </Text>
        )}
        {unnamed && (
          <Text style={styles.hint}>
            {tr('Операции по счетам «Долг», где не указан человек. Откройте операцию и впишите имя — сумма перейдёт к этому человеку.')}
            {Math.abs(row?.opening ?? 0) >= 0.5 ? '\n' + tr('Начальный остаток счетов: {amount}', { amount: formatAmount(row!.opening!, settings) }) : ''}
          </Text>
        )}
      </View>
      <FlatList
        data={ops}
        keyExtractor={t => t.id}
        contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: spacing.xxl }}
        renderItem={({ item, index }) => (
          <View style={[styles.row, index === 0 && styles.first, index === ops.length - 1 && styles.last]}>
            <TransactionItem transaction={item} onPress={() => navigation.navigate('EditTransaction', { transactionId: item.id })} />
          </View>
        )}
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        ListEmptyComponent={<Text style={styles.empty}>{tr('Операций нет')}</Text>}
      />
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    summary: { alignItems: 'center', paddingVertical: spacing.lg },
    summaryLabel: { ...T.subhead, color: colors.textSecondary },
    summaryValue: { ...T.title2, marginTop: 4, fontVariant: ['tabular-nums'] },
    hint: { ...T.footnote, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm, paddingHorizontal: spacing.lg },
    row: { backgroundColor: colors.card },
    first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
    last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
    sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: spacing.md },
    empty: { ...T.subhead, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xl },
  });
}
