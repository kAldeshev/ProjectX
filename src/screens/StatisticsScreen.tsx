import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import Svg, { Path, Line, Circle, Text as SvgText } from 'react-native-svg';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { fontSize, spacing, radius, type as T } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { getLast6Months, formatMonthShort, parseISO, isSameMonth } from '../utils/dateUtils';
import { tr } from '../i18n';
import { signedAmount } from '../utils/amounts';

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

  const maxBar = Math.max(...monthlyData.map(d => Math.max(d.income, d.expense)), 1);
  const barW = 12;
  const barSpacing = 50;
  const barChartH = 100;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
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

        {/* Bar chart: income/expense by month */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>{tr('Доходы / Расходы')}</Text>
          <View style={styles.barChartWrap}>
            <Svg width={monthlyData.length * barSpacing + 20} height={barChartH + 24} style={{ alignSelf: 'center' }}>
              {monthlyData.map((d, i) => {
                const incH = Math.max((d.income / maxBar) * barChartH, 2);
                const expH = Math.max((d.expense / maxBar) * barChartH, 2);
                const cx = 10 + i * barSpacing + barSpacing / 2;
                return (
                  <React.Fragment key={i}>
                    {/* Income bar */}
                    <Path
                      d={`M ${cx - barW - 1} ${barChartH - incH} L ${cx - 1} ${barChartH - incH} L ${cx - 1} ${barChartH} L ${cx - barW - 1} ${barChartH} Z`}
                      fill={colors.income}
                      opacity={i === monthlyData.length - 1 ? 1 : 0.6}
                    />
                    {/* Expense bar */}
                    <Path
                      d={`M ${cx + 1} ${barChartH - expH} L ${cx + barW + 1} ${barChartH - expH} L ${cx + barW + 1} ${barChartH} L ${cx + 1} ${barChartH} Z`}
                      fill={colors.expense}
                      opacity={i === monthlyData.length - 1 ? 1 : 0.6}
                    />
                    <SvgText x={cx} y={barChartH + 16} fontSize={9} fill={colors.textSecondary} textAnchor="middle">
                      {d.label}
                    </SvgText>
                  </React.Fragment>
                );
              })}
            </Svg>
          </View>
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: colors.income }]} />
              <Text style={styles.legendText}>{tr('Доход')}</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: colors.expense }]} />
              <Text style={styles.legendText}>{tr('Расход')}</Text>
            </View>
          </View>
        </View>

        {/* Account balances */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>{tr('Счета')}</Text>
          {accounts.filter(a => a.includeInTotal).map(account => (
            <View key={account.id} style={styles.accountRow}>
              <Text style={styles.accountName}>{account.name}</Text>
              <Text style={[styles.accountBalance, { color: account.assetType === 'asset' ? colors.asset : colors.liability }]}>
                {formatAmount(account.balance, settings)}
              </Text>
            </View>
          ))}
        </View>

      </ScrollView>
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
});
}


