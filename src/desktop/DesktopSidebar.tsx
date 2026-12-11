import React, { useMemo } from 'react';
import { View, Pressable, ScrollView, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Text } from '../components/AppText';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { formatAmount } from '../utils/formatters';
import { withSymbol } from '../utils/currency';
import { useDesktopStore } from './desktopStore';
import { tr } from '../i18n';

const ICONS: Record<string, string> = {
  Overview: 'dashboard',
  Transactions: 'receipt-long',
  Reports: 'bar-chart',
  Budgets: 'account-balance',
  Assets: 'account-balance-wallet',
  More: 'settings',
};

const hover = (s: { hovered?: boolean }) => !!s.hovered;

/** The desktop sidebar: the sections, then every account with its balance; a click shows its operations. */
export function DesktopSidebarView({ state, descriptors, navigation }: BottomTabBarProps) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const accounts = useAccountsStore(s => s.accounts);
  const total = useAccountsStore(s => s.getTotalBalance)();
  const settings = useSettingsStore(s => s.settings);
  const accountId = useDesktopStore(s => s.accountId);
  const setAccountId = useDesktopStore(s => s.setAccountId);
  const current = state.routes[state.index]?.name;

  const sorted = useMemo(() => [...accounts].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)), [accounts]);

  const go = (name: string) => {
    const route = state.routes.find(r => r.name === name);
    if (!route) return;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (!event.defaultPrevented) navigation.navigate(name as never);
  };

  return (
    <View style={styles.bar}>
      <View style={styles.brand}>
        <View style={styles.logo}><MaterialIcons name="account-balance-wallet" size={18} color="#FFFFFF" /></View>
        <Text style={styles.brandText}>MoneyControl</Text>
      </View>

      {state.routes.map(route => {
        const active = route.name === current;
        const label = (descriptors[route.key]?.options.title ?? route.name) as string;
        return (
          <Pressable
            key={route.key}
            onPress={() => { if (route.name === 'Transactions') setAccountId(null); go(route.name); }}
            style={s => [styles.item, active && styles.itemActive, !active && hover(s as any) && styles.itemHover]}
            accessibilityRole="link"
          >
            <MaterialIcons name={(ICONS[route.name] ?? 'circle') as any} size={20} color={active ? colors.primary : colors.textSecondary} />
            <Text style={[styles.itemText, active && { color: colors.primary }]} numberOfLines={1}>{label}</Text>
          </Pressable>
        );
      })}

      <View style={styles.accountsHead}>
        <Text style={styles.section}>{tr('СЧЕТА')}</Text>
        <Text style={[styles.total, { color: total >= 0 ? colors.text : colors.liability }]} numberOfLines={1}>{formatAmount(total, settings)}</Text>
      </View>
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        {sorted.map(a => {
          const active = current === 'Transactions' && accountId === a.id;
          const debt = a.assetType === 'liability' || a.balance < 0;
          return (
            <Pressable
              key={a.id}
              onPress={() => { setAccountId(a.id); go('Transactions'); }}
              style={s => [styles.account, active && styles.itemActive, !active && hover(s as any) && styles.itemHover]}
            >
              <View style={[styles.dot, { backgroundColor: a.color || colors.textTertiary }]} />
              <Text style={styles.accountName} numberOfLines={1}>{a.name}</Text>
              <Text style={[styles.accountBalance, { color: debt ? colors.liability : colors.textSecondary }]} numberOfLines={1}>
                {formatAmount(a.assetType === 'liability' ? Math.abs(a.balance) : a.balance, withSymbol(settings, a.currency))}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    bar: {
      width: 248,
      backgroundColor: colors.scheme === 'light' ? '#EBEBF0' : colors.surface,
      borderRightColor: colors.border,
      borderRightWidth: StyleSheet.hairlineWidth,
      paddingTop: 16,
      paddingBottom: 12,
    },
    brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, marginBottom: 16 },
    logo: { width: 28, height: 28, borderRadius: 7, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
    brandText: { fontSize: 16, fontWeight: '700', color: colors.text, letterSpacing: -0.2 },
    item: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 10, paddingHorizontal: 10, height: 36, borderRadius: 8 },
    itemActive: { backgroundColor: colors.primaryBg },
    itemHover: { backgroundColor: colors.scheme === 'light' ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)' },
    itemText: { fontSize: 14, fontWeight: '600', color: colors.text, flex: 1 },
    accountsHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: 22, marginBottom: 6, gap: 8 },
    section: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: colors.textTertiary },
    total: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'], flexShrink: 1 },
    account: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 10, paddingHorizontal: 10, height: 32, borderRadius: 8 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    accountName: { flex: 1, fontSize: 13, color: colors.text },
    accountBalance: { fontSize: 13, fontVariant: ['tabular-nums'] },
  });
}
