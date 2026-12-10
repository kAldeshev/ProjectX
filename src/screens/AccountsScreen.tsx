import React, { useMemo } from 'react';
import { View, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, Account } from '../types';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { fontSize, spacing, radius, shadow, type as T } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { tr } from '../i18n';
import { formatAmount } from '../utils/formatters';
import { withSymbol } from '../utils/currency';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  cash: 'Наличные',
  card: 'Карта',
  savings: 'Сбережения',
  investment: 'Инвестиции',
  loan: 'Кредит',
  debt: 'Долг',
  other: 'Другое',
};

export function AccountsScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const accounts = useAccountsStore(s => s.accounts);
  const getTotalBalance = useAccountsStore(s => s.getTotalBalance);
  const settings = useSettingsStore(s => s.settings);

  const assets = accounts.filter(a => a.assetType === 'asset');
  const liabilities = accounts.filter(a => a.assetType === 'liability');
  const totalBalance = getTotalBalance();

  function renderAccount(account: Account) {
    return (
      <TouchableOpacity
        style={styles.accountRow}
        onPress={() => navigation.navigate('EditAccount', { accountId: account.id })}
        activeOpacity={0.8}
      >
        <View style={[styles.accountIcon, { backgroundColor: `${account.color}22` }]}>
          <MaterialIcons name={account.icon as any} size={24} color={account.color} />
        </View>
        <View style={styles.accountInfo}>
          <Text style={styles.accountName}>{account.name}</Text>
          <Text style={styles.accountType}>{tr(ACCOUNT_TYPE_LABELS[account.type])}</Text>
        </View>
        <View style={styles.accountRight}>
          <Text style={[styles.accountBalance, { color: account.assetType === 'liability' || account.balance < 0 ? colors.expense : colors.text }]}>
            {formatAmount(account.assetType === 'liability' ? Math.abs(account.balance) : account.balance, withSymbol(settings, account.currency))}
          </Text>
          <MaterialIcons name="chevron-right" size={20} color={colors.textTertiary} />
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>{tr('Счета')}</Text>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => navigation.navigate('AddAccount')}
        >
          <MaterialIcons name="add" size={22} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Total Balance */}
      <View style={styles.totalCard}>
        <Text style={styles.totalLabel}>{tr('Общий баланс')}</Text>
        <Text style={styles.totalAmount}>{formatAmount(totalBalance, settings)}</Text>
      </View>

      {/* Lists */}
      <FlatList
        data={accounts}
        keyExtractor={item => item.id}
        ListHeaderComponent={() => (
          <>
            {assets.length > 0 && (
              <View>
                <Text style={styles.groupLabel}>{tr('Активы')}</Text>
                {assets.map(a => <React.Fragment key={a.id}>{renderAccount(a)}</React.Fragment>)}
              </View>
            )}
            {liabilities.length > 0 && (
              <View>
                <Text style={styles.groupLabel}>{tr('Обязательства')}</Text>
                {liabilities.map(a => <React.Fragment key={a.id}>{renderAccount(a)}</React.Fragment>)}
              </View>
            )}
          </>
        )}
        renderItem={() => null}
        contentContainerStyle={{ paddingBottom: 100 }}
        showsVerticalScrollIndicator={false}
      />

      <TouchableOpacity
        style={styles.fab}
        onPress={() => navigation.navigate('AddAccount')}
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: { ...T.title2, color: colors.text },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primaryBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalCard: {
    backgroundColor: colors.card,
    marginHorizontal: spacing.lg,
    borderRadius: radius.xl,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    ...shadow.sm,
  },
  totalLabel: { fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: 4 },
  totalAmount: { fontSize: fontSize.h1, fontWeight: '700', color: colors.text },
  groupLabel: {
    fontSize: fontSize.sm,
    fontWeight: '700',
    color: colors.textSecondary,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  accountIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountInfo: { flex: 1 },
  accountName: { fontSize: fontSize.md, fontWeight: '600', color: colors.text },
  accountType: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  accountRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  accountBalance: { fontSize: fontSize.md, fontWeight: '700' },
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


