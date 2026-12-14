import React, { useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import Svg, { Path, Line, Circle, Rect, Text as SvgText } from 'react-native-svg';
import { Transaction } from '../types';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { fontSize, spacing, radius, type as T } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { withSymbol, currencySymbol } from '../utils/currency';
import { TxListSheet } from '../components/TxListSheet';
import { getLast6Months, formatMonthShort, parseISO, isSameMonth } from '../utils/dateUtils';
import { tr, localeTag } from '../i18n';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { upcomingMandatory } from '../utils/planning';
import { debtReturnStats } from '../utils/debts';
import { signedAmount } from '../utils/amounts';
import { useSharedStore, personName, myUid } from '../sync/shared';
import { PeriodBar, usePeriod } from '../components/PeriodBar';


export function StatisticsScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation();
  const transactions = useTransactionsStore(s => s.transactions);
  const accounts = useAccountsStore(s => s.accounts);
  const getAssetTotal = useAccountsStore(s => s.getAssetTotal);
  const getLiabilityTotal = useAccountsStore(s => s.getLiabilityTotal);
  const settings = useSettingsStore(s => s.settings);

  const months = getLast6Months();
  const [drill, setDrill] = useState<null | { title: string; color: string; txs: Transaction[] }>(null);
  const nav = useNavigation<any>();
  const symbol = settings.currencySymbol;

  const monthlyData = useMemo(() => months.map(month => {
    const mt = transactions.filter(t => isSameMonth(parseISO(t.date), month));
    const income = mt.filter(t => t.type === 'income').reduce((s, t) => s + signedAmount(t), 0);
    const expense = mt.filter(t => t.type === 'expense').reduce((s, t) => s + signedAmount(t), 0);
    return { month, income, expense, label: formatMonthShort(month) };
  }), [transactions, months]);

  const assetTotal = getAssetTotal();
  const liabilityTotal = getLiabilityTotal();

  // Simple balance line chart data (asset total over time, using running estimate)
  const lineData = monthlyData.map((d, i) => ({
    x: i,
    y: assetTotal - monthlyData.slice(i + 1).reduce((s, m) => s + (m.income - m.expense), 0),
    label: d.label,
  }));

  const maxY = Math.max(...lineData.map(d => d.y), 1);
  const minY = Math.min(...lineData.map(d => d.y), 0);
  const yRange = maxY - minY || 1;

  const chartW = 320;
  const chartH = 120;
  const pad = 24;
  const stepX = (chartW - pad * 2) / (lineData.length - 1 || 1);

  const toSvgX = (i: number) => pad + i * stepX;
  const toSvgY = (v: number) => chartH - pad - ((v - minY) / yRange) * (chartH - pad * 2);

  const pathD = lineData.map((d, i) =>
    `${i === 0 ? 'M' : 'L'} ${toSvgX(d.x)} ${toSvgY(d.y)}`
  ).join(' ');

  const cats = useCategoriesStore(s => s.customCategories);
  const today = new Date();
  const mandatoryLeft = useMemo(
    () => upcomingMandatory(transactions, today, new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59)).reduce((s, p) => s + p.amount, 0),
    [cats, transactions],
  );
  const freeBalance = assetTotal - liabilityTotal - mandatoryLeft;

  const byCurrency = useMemo(() => {
    const m = new Map<string, { currency: string; assets: number; liabilities: number }>();
    for (const a of accounts) {
      const c = a.currency || settings.currency;
      const row = m.get(c) ?? { currency: c, assets: 0, liabilities: 0 };
      if (a.assetType === 'liability') row.liabilities += Math.abs(a.balance); else row.assets += a.balance;
      m.set(c, row);
    }
    return [...m.values()].sort((x, y) => y.assets + y.liabilities - (x.assets + x.liabilities));
  }, [accounts, settings.currency]);
  const money = (v: number, currency: string) =>
    `${Math.round(v).toLocaleString(localeTag())} ${currencySymbol(currency)}`;

  // Accounts not used for 60 days or more, counted from today: the last operation up to today
  // (planned future ones do not count). An account without operations counts from the day it was made.
  const sleeping = useMemo(() => {
    const now = Date.now();
    const last = new Map<string, number>();
    for (const t of transactions) {
      const at = Date.parse(t.date);
      if (!(at <= now)) continue;
      for (const id of [t.accountId, t.toAccountId]) if (id && (last.get(id) ?? 0) < at) last.set(id, at);
    }
    return accounts
      .map(account => {
        const used = last.get(account.id);
        const since = used ?? (account.createdAt ? Date.parse(account.createdAt) : NaN);
        const days = Number.isFinite(since) ? Math.floor((now - since) / 86400000) : null;
        return { account, days, never: used === undefined };
      })
      .filter(x => x.days === null || x.days >= 60)
      .sort((x, y) => (y.days ?? 99999) - (x.days ?? 99999));
  }, [accounts, transactions]);

  // Shared accounts that show who added operations: who spent how much in the chosen period.
  const sharedDocs = useSharedStore(s => s.docs);
  const [sharedOpen, setSharedOpen] = useState(false);
  const sharedPeriod = usePeriod();
  const shared = useMemo(() => {
    const me = myUid();
    const { start, end } = sharedPeriod.bounds;
    return accounts.flatMap(a => {
      const d = a.shared ? sharedDocs.find(x => x.id === a.shared!.id) : undefined;
      if (!d || !d.showAuthors || !me) return [];
      const by = new Map<string, { uid: string; sum: number; txs: Transaction[] }>();
      for (const t of transactions) {
        if (t.type !== 'expense' || t.accountId !== a.id) continue;
        const at = parseISO(t.date);
        if (at < start || at > end) continue;
        const uid = t.authorUid ?? me;
        const row = by.get(uid) ?? { uid, sum: 0, txs: [] };
        row.sum += signedAmount(t);
        row.txs.push(t);
        by.set(uid, row);
      }
      const people = [...by.values()].sort((x, y) => y.sum - x.sum)
        .map(r => ({ ...r, name: personName(d, r.uid) || (r.uid === me ? tr('Вы') : tr('Бывший участник')) }));
      return [{ account: a, people, total: people.reduce((x, r) => x + r.sum, 0) }];
    });
  }, [accounts, sharedDocs, transactions, sharedPeriod.bounds]);

  const returns = useMemo(() => {
    const since = new Date(); since.setFullYear(since.getFullYear() - 1);
    return debtReturnStats(transactions, accounts, since);
  }, [transactions, accounts]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tr('Статистика')}</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 40 }}>

        {/* Summary header */}
        <View style={styles.summaryRow}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>{tr('Актив')}</Text>
            <Text style={[styles.summaryValue, { color: colors.asset }]}>{formatAmount(assetTotal, settings)}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>{tr('Пассив')}</Text>
            <Text style={[styles.summaryValue, { color: colors.liability }]}>{formatAmount(liabilityTotal, settings)}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>{tr('Баланс')}</Text>
            <Text style={[styles.summaryValue, { color: colors.text }]}>{formatAmount(assetTotal - liabilityTotal, settings)}</Text>
          </View>
        </View>

        {/* Line chart: balance trend */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>{tr('Баланс')}</Text>
          <Svg width={chartW} height={chartH} style={{ alignSelf: 'center' }}>
            {/* Grid lines */}
            {[0, 0.5, 1].map(r => (
              <Line
                key={r}
                x1={pad} y1={toSvgY(minY + r * yRange)}
                x2={chartW - pad} y2={toSvgY(minY + r * yRange)}
                stroke={colors.border}
                strokeWidth={1}
                strokeDasharray="4,3"
              />
            ))}
            {/* Line path */}
            <Path d={pathD} stroke={colors.asset} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {/* Points */}
            {lineData.map((d, i) => (
              <React.Fragment key={i}>
                <Rect x={toSvgX(d.x) - stepX / 2} y={0} width={stepX} height={chartH} fill="transparent"
                  onPress={() => setDrill({
                    title: `${tr('Баланс')} · ${months[i].toLocaleString(localeTag(), { month: 'long', year: 'numeric' })}`,
                    color: colors.asset,
                    txs: transactions.filter(t => isSameMonth(parseISO(t.date), months[i])),
                  })} />
                <Circle cx={toSvgX(d.x)} cy={toSvgY(d.y)} r={4} fill={colors.asset} />
                <SvgText
                  x={toSvgX(d.x)}
                  y={chartH - 4}
                  fontSize={9}
                  fill={colors.textSecondary}
                  textAnchor="middle"
                >
                  {d.label}
                </SvgText>
              </React.Fragment>
            ))}
          </Svg>
        </View>

        {/* Free balance: what is left after this month's unpaid mandatory payments */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>{tr('Свободный остаток')}</Text>
          <Text style={[styles.big, { color: freeBalance >= 0 ? colors.text : colors.expense }]}>{formatAmount(freeBalance, settings)}</Text>
          <Text style={styles.hint}>
            {tr('Баланс {balance} минус обязательные платежи до конца месяца {mandatory}', {
              balance: formatAmount(assetTotal - liabilityTotal, settings), mandatory: formatAmount(mandatoryLeft, settings),
            })}
          </Text>
        </View>

        {/* Assets and liabilities by currency */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>{tr('Структура по валюте')}</Text>
          <View style={styles.accountRow}>
            <Text style={[styles.hint, { flex: 1 }]}>{tr('Валюта')}</Text>
            <Text style={[styles.hint, styles.col]}>{tr('Актив')}</Text>
            <Text style={[styles.hint, styles.col]}>{tr('Пассив')}</Text>
          </View>
          {byCurrency.map(c => (
            <View key={c.currency} style={styles.accountRow}>
              <Text style={[styles.accountName, { flex: 1 }]}>{c.currency}</Text>
              <Text style={[styles.accountBalance, styles.col, { color: colors.asset }]}>{money(c.assets, c.currency)}</Text>
              <Text style={[styles.accountBalance, styles.col, { color: colors.liability }]}>{money(c.liabilities, c.currency)}</Text>
            </View>
          ))}
        </View>

        {/* Accounts without operations for a long time */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>{tr('Замороженные и «спящие» счета')}</Text>
          {sleeping.length === 0 ? (
            <Text style={styles.hint}>{tr('Нет счетов без операций дольше 60 дней.')}</Text>
          ) : sleeping.map(s => (
            <TouchableOpacity key={s.account.id} style={styles.accountRow} onPress={() => nav.navigate('AccountTransactions', { accountId: s.account.id })}>
              <View style={{ flex: 1 }}>
                <Text style={styles.accountName}>{s.account.name}</Text>
                <Text style={styles.hint}>{s.never ? tr('операций не было') : tr('{days} дн. без операций', { days: s.days })}</Text>
              </View>
              <Text style={[styles.accountBalance, { color: s.account.assetType === 'asset' ? colors.asset : colors.liability }]}>
                {formatAmount(s.account.assetType === 'liability' ? Math.abs(s.account.balance) : s.account.balance, withSymbol(settings, s.account.currency))}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Shared accounts: who spent how much (only accounts that show who added operations) */}
        {shared.length > 0 && (
          <View style={styles.chartCard}>
            <TouchableOpacity style={styles.rowCenter} onPress={() => setSharedOpen(o => !o)} accessibilityRole="button" accessibilityState={{ expanded: sharedOpen }}>
              <Text style={[styles.chartTitle, { flex: 1, marginBottom: 0 }]}>{tr('Совместные счета')}</Text>
              <MaterialIcons name={sharedOpen ? 'expand-less' : 'expand-more'} size={24} color={colors.textSecondary} />
            </TouchableOpacity>
            {sharedOpen && (
              <>
                <PeriodBar state={sharedPeriod.state} setState={sharedPeriod.setState} />
                {shared.map(({ account, people, total }) => (
                  <View key={account.id} style={{ marginTop: spacing.md }}>
                    <View style={styles.accountRow}>
                      <Text style={[styles.accountName, { fontWeight: '700', flex: 1 }]} numberOfLines={1}>{account.name}</Text>
                      <Text style={styles.accountBalance}>{formatAmount(total, withSymbol(settings, account.currency))}</Text>
                    </View>
                    {people.length === 0 ? (
                      <Text style={styles.hint}>{tr('Расходов нет.')}</Text>
                    ) : people.map(p => (
                      <TouchableOpacity key={p.uid} style={styles.accountRow} onPress={() => setDrill({ title: `${account.name} · ${p.name}`, color: colors.expense, txs: p.txs })}>
                        <Text style={[styles.accountName, { flex: 1 }]} numberOfLines={1}>{p.name}</Text>
                        <Text style={[styles.accountBalance, { color: colors.expense }]}>{formatAmount(p.sum, withSymbol(settings, account.currency))}</Text>
                        <MaterialIcons name="chevron-right" size={18} color={colors.textTertiary} />
                      </TouchableOpacity>
                    ))}
                  </View>
                ))}
                <Text style={[styles.hint, { marginTop: spacing.sm }]}>{tr('Расходы по тому, кто их добавил. Нажмите на человека, чтобы увидеть операции.')}</Text>
              </>
            )}
          </View>
        )}

        {/* How quickly debts come back */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>{tr('Как быстро возвращают долги')}</Text>
          {returns.theyReturnDays === null && returns.iReturnDays === null ? (
            <Text style={styles.hint}>{tr('За последний год нет возвращённых долгов.')}</Text>
          ) : (
            <>
              {returns.theyReturnDays !== null && (
                <View style={styles.accountRow}>
                  <Text style={styles.accountName}>{tr('Вам возвращают в среднем за')}</Text>
                  <Text style={[styles.accountBalance, { color: colors.asset }]}>{tr('{days} дн.', { days: Math.round(returns.theyReturnDays) })}</Text>
                </View>
              )}
              {returns.iReturnDays !== null && (
                <View style={styles.accountRow}>
                  <Text style={styles.accountName}>{tr('Вы возвращаете в среднем за')}</Text>
                  <Text style={[styles.accountBalance, { color: colors.liability }]}>{tr('{days} дн.', { days: Math.round(returns.iReturnDays) })}</Text>
                </View>
              )}
              {returns.people.slice(0, 8).map(p => (
                <View key={p.person + p.lent} style={styles.accountRow}>
                  <Text style={[styles.hint, { flex: 1 }]}>{p.person} · {p.lent ? tr('брал у вас') : tr('давал вам')}</Text>
                  <Text style={styles.hint}>{tr('{days} дн.', { days: Math.round(p.days) })}</Text>
                </View>
              ))}
              <Text style={[styles.hint, { marginTop: spacing.xs }]}>{tr('Люди, с которыми были долги за последний год.')}</Text>
            </>
          )}
        </View>

      </ScrollView>
      <TxListSheet data={drill} onClose={() => setDrill(null)} />
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  backBtn: { padding: spacing.xs, marginRight: spacing.sm },
  headerTitle: { ...T.headline, color: colors.text },
  summaryRow: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
  summaryItem: { flex: 1, alignItems: 'center' },
  summaryLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
  summaryValue: { fontSize: fontSize.sm, fontWeight: '700', marginTop: 4 },
  summaryDivider: { width: 1, backgroundColor: colors.border },
  chartCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
  chartTitle: { fontSize: fontSize.md, fontWeight: '700', color: colors.text, marginBottom: spacing.md },
  barChartWrap: { alignItems: 'center' },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xl, marginTop: spacing.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: fontSize.xs, color: colors.textSecondary },
  accountRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.xs },
  accountName: { fontSize: fontSize.sm, color: colors.text },
  accountBalance: { fontSize: fontSize.sm, fontWeight: '600' },
  big: { ...T.title2, marginBottom: spacing.xs },
  hint: { fontSize: fontSize.xs, color: colors.textSecondary },
  col: { width: 110, textAlign: 'right' },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
});
}


