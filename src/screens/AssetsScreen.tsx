import React, { useMemo, useState } from 'react';
import { View, SectionList, TouchableOpacity, Modal, StyleSheet, Platform } from 'react-native';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { SharedBadge } from '../components/SharedBadge';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { Account, RootStackParamList } from '../types';
import { formatAmount } from '../utils/formatters';
import { withSymbol } from '../utils/currency';
import { fontSize, spacing, radius, type as T, shadow } from '../theme';
import { haptic } from '../utils/haptics';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { useTourTarget } from '../components/Tour';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { debtsByPerson } from '../utils/debts';
import { tr } from '../i18n';
import { useIsDesktop, useDesktopStore } from '../desktop';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function AssetsScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const accounts = useAccountsStore(s => s.accounts);
  const groups = useAccountsStore(s => s.groups);
  const getAssetTotal = useAccountsStore(s => s.getAssetTotal);
  const getLiabilityTotal = useAccountsStore(s => s.getLiabilityTotal);
  const getTotalBalance = useAccountsStore(s => s.getTotalBalance);
  const removeAccount = useAccountsStore(s => s.remove);
  const settings = useSettingsStore(s => s.settings);
  const transactions = useTransactionsStore(s => s.transactions);
  const debts = useMemo(() => debtsByPerson(transactions, accounts).filter(d => Math.abs(d.balance) >= 0.5), [transactions, accounts]);

  const [menuAccount, setMenuAccount] = useState<Account | null>(null);
  const totalsRef = useTourTarget('assets-totals');
  const addRef = useTourTarget('assets-add');
  const firstRef = useTourTarget('assets-first');

  const assetTotal = getAssetTotal();
  const liabilityTotal = getLiabilityTotal();
  const balance = getTotalBalance();
  const desktop = useIsDesktop();

  // Build sections: assets then liabilities, grouped by group
  const assetGroups = groups
    .filter(g => accounts.some(a => a.groupId === g.id && a.assetType === 'asset'))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(g => ({
      title: g.name,
      groupId: g.id,
      assetType: 'asset' as const,
      data: accounts
        .filter(a => a.groupId === g.id && a.assetType === 'asset')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    }));

  const liabilityGroups = groups
    .filter(g => accounts.some(a => a.groupId === g.id && a.assetType === 'liability'))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(g => ({
      title: g.name,
      groupId: g.id,
      assetType: 'liability' as const,
      data: accounts
        .filter(a => a.groupId === g.id && a.assetType === 'liability')
        .sort((a, b) => a.sortOrder - b.sortOrder),
    }));

  const sections = [...assetGroups, ...liabilityGroups];

  const handleDelete = (account: Account) => {
    const count = useTransactionsStore.getState().getByAccount(account.id).length;
    const message = tr('Удалить "{name}"?', { name: account.name })
      + (count ? '\n\n' + tr('Его операции ({count}) останутся в истории и отчётах под названием «{name}».', { count, name: account.name }) : '');
    Alert.alert(tr('Удалить счет'), message, [
      { text: tr('Отмена'), style: 'cancel' },
      { text: tr('Удалить'), style: 'destructive', onPress: () => removeAccount(account.id) },
    ]);
    setMenuAccount(null);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{tr('Счета')}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Статистика')} hitSlop={8} onPress={() => navigation.navigate('Statistics')} style={styles.iconBtn}>
          <MaterialIcons name="bar-chart" size={24} color={colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Добавить')} hitSlop={8} ref={addRef} onPress={() => navigation.navigate('AddAccount')} style={styles.iconBtn}>
          <MaterialIcons name="add" size={26} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Актив / Пассив / Баланс totals */}
      <View style={styles.totalsRow} ref={totalsRef} collapsable={false}>
        <View style={styles.totalItem}>
          <Text style={styles.totalLabel}>{tr('Актив')}</Text>
          <Text style={[styles.totalAmount, { color: colors.asset }]}>
            {formatAmount(assetTotal, settings)}
          </Text>
        </View>
        <View style={styles.totalDivider} />
        <View style={styles.totalItem}>
          <Text style={styles.totalLabel}>{tr('Пассив')}</Text>
          <Text style={[styles.totalAmount, { color: colors.liability }]}>
            {formatAmount(liabilityTotal, settings)}
          </Text>
        </View>
        <View style={styles.totalDivider} />
        <View style={styles.totalItem}>
          <Text style={styles.totalLabel}>{tr('Баланс')}</Text>
          <Text style={[styles.totalAmount, { color: balance >= 0 ? colors.asset : colors.liability }]}>
            {formatAmount(balance, settings)}
          </Text>
        </View>
      </View>

      {/* Account list */}
      <SectionList
        sections={sections}
        keyExtractor={item => item.id}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{tr(section.title)}</Text>
          </View>
        )}
        renderItem={({ item, index, section }) => (
          <View style={[styles.groupRow, index === 0 && styles.groupFirst, index === section.data.length - 1 && styles.groupLast]}>
            <TouchableOpacity
              ref={section === sections[0] && index === 0 ? firstRef : undefined}
              style={styles.accountRow}
              activeOpacity={0.6}
              onPress={() => {
                // The desktop shows an account's operations in the main table, filtered to it.
                if (desktop) { useDesktopStore.getState().setAccountId(item.id); navigation.navigate('Main', { screen: 'Transactions' } as any); }
                else navigation.navigate('AccountTransactions', { accountId: item.id });
              }}
              onLongPress={() => { haptic.medium(); setMenuAccount(item); }}
            >
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.accountName, { flex: 0, flexShrink: 1, flexBasis: 'auto' }]} numberOfLines={1}>{item.name}</Text>
                <SharedBadge account={item} />
                {!!item.note?.trim() && (
                  <TouchableOpacity hitSlop={10} onPress={() => Alert.alert(item.name, item.note)} accessibilityLabel={tr('Краткая информация')}>
                    <MaterialIcons name="info-outline" size={17} color={colors.textTertiary} />
                  </TouchableOpacity>
                )}
              </View>
              <Text style={[
                styles.accountBalance,
                { color: item.assetType === 'liability' || item.balance < 0 ? colors.liability : colors.asset },
              ]}>
                {/* A liability shows the size of the debt, without a minus: it is already under «Пассив». */}
                {formatAmount(item.assetType === 'liability' ? Math.abs(item.balance) : item.balance, withSymbol(settings, item.currency))}
              </Text>
              <MaterialIcons name="chevron-right" size={22} color={colors.textTertiary} />
            </TouchableOpacity>
            {index < section.data.length - 1 && <View style={styles.separator} />}
          </View>
        )}
        renderSectionFooter={() => <View style={{ height: spacing.md }} />}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={debts.length > 0 ? (
          // Who owes whom, from the operations on «Долг» accounts.
          <View>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{tr('Долги по людям')}</Text>
            </View>
            {debts.map((d, index) => (
              <View key={d.person || '-'} style={[styles.groupRow, index === 0 && styles.groupFirst, index === debts.length - 1 && styles.groupLast]}>
                <TouchableOpacity style={styles.accountRow} activeOpacity={0.6}
                  onPress={() => navigation.navigate('PersonDebts', { person: d.person })}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.accountName} numberOfLines={1}>{d.person || tr('Без имени')}</Text>
                    <Text style={styles.debtHint}>{!d.person ? tr('не указан человек') : d.balance > 0 ? tr('должен вам') : tr('вы должны')}</Text>
                  </View>
                  <Text style={[styles.accountBalance, { color: d.balance > 0 ? colors.asset : colors.liability }]}>
                    {formatAmount(Math.abs(d.balance), settings)}
                  </Text>
                  <MaterialIcons name="chevron-right" size={22} color={colors.textTertiary} />
                </TouchableOpacity>
                {index < debts.length - 1 && <View style={styles.separator} />}
              </View>
            ))}
          </View>
        ) : undefined}
        ListEmptyComponent={
          <View style={styles.empty}>
            <MaterialIcons name="account-balance-wallet" size={56} color={colors.textTertiary} />
            <Text style={styles.emptyText}>{tr('Нет счетов')}</Text>
            <TouchableOpacity style={styles.addBtn} onPress={() => navigation.navigate('AddAccount')}>
              <Text style={styles.addBtnText}>{tr('Добавить счет')}</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* Context menu modal */}
      <Modal
        visible={menuAccount !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuAccount(null)}
      >
        <TouchableOpacity style={styles.overlay} onPress={() => setMenuAccount(null)} activeOpacity={1}>
          <View style={styles.menu}>
            <Text style={styles.menuTitle}>{menuAccount?.name}</Text>
            {Platform.OS === 'android' && (
              <>
                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => { const id = menuAccount?.id; setMenuAccount(null); navigation.navigate('SharedAccounts', { accountId: id }); }}
                >
                  <MaterialIcons name="group" size={20} color={colors.text} />
                  <Text style={styles.menuItemText}>{menuAccount?.shared ? tr('Совместный доступ') : tr('Сделать совместным')}</Text>
                </TouchableOpacity>
                <View style={styles.menuSep} />
              </>
            )}
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => { const id = menuAccount?.id; setMenuAccount(null); navigation.navigate('AddAccount', { copyFrom: id }); }}
            >
              <MaterialIcons name="content-copy" size={20} color={colors.text} />
              <Text style={styles.menuItemText}>{tr('Копировать счёт')}</Text>
            </TouchableOpacity>
            <View style={styles.menuSep} />
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => { if (menuAccount) { navigation.navigate('EditAccount', { accountId: menuAccount.id }); setMenuAccount(null); } }}
            >
              <MaterialIcons name="edit" size={20} color={colors.text} />
              <Text style={styles.menuItemText}>{tr('Изменить')}</Text>
            </TouchableOpacity>
            <View style={styles.menuSep} />
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => menuAccount && handleDelete(menuAccount)}
            >
              <MaterialIcons name="delete" size={20} color={colors.expense} />
              <Text style={[styles.menuItemText, { color: colors.expense }]}>{tr('Удалить')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  headerTitle: { flex: 1, ...T.largeTitle, color: colors.text },
  iconBtn: { padding: spacing.sm },
  totalsRow: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    marginHorizontal: spacing.md,
    borderRadius: radius.lg,
    marginBottom: spacing.sm,
  },
  totalItem: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm + 6 },
  totalLabel: { ...T.caption, color: colors.textSecondary, marginBottom: 2 },
  totalAmount: { ...T.subhead, fontWeight: '600', fontVariant: ['tabular-nums'] },
  totalDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.sm },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md + spacing.md,
    paddingTop: spacing.md,
    paddingBottom: 6,
  },
  sectionTitle: { flex: 1, ...T.sectionHeader, color: colors.textSecondary },
  groupRow: { marginHorizontal: spacing.md, backgroundColor: colors.card, overflow: 'hidden' },
  groupFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  groupLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    minHeight: 48,
    paddingVertical: spacing.sm + 2,
  },
  debtHint: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  accountName: { ...T.body, color: colors.text, flex: 1 },
  accountBalance: { ...T.body, fontWeight: '500', fontVariant: ['tabular-nums'] },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: spacing.md },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, gap: spacing.md },
  emptyText: { fontSize: fontSize.xl, fontWeight: '600', color: colors.textSecondary },
  addBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.round,
    marginTop: spacing.md,
  },
  addBtnText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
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
  overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center' },
  menu: { backgroundColor: colors.surface, borderRadius: radius.xl, paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, minWidth: 250, ...shadow.lg },
  menuTitle: { ...T.footnote, color: colors.textSecondary, marginBottom: spacing.xs, paddingHorizontal: spacing.sm, textAlign: 'center' },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.sm },
  menuItemText: { ...T.body, color: colors.text },
  menuSep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
});
}


