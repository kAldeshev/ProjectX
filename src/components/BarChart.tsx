import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { tr } from '../i18n';
import { colors, fontSize, spacing } from '../theme';

interface Bar {
  label: string;
  income: number;
  expense: number;
  isCurrent?: boolean;
}

interface Props {
  data: Bar[];
  height?: number;
}

export function BarChart({ data, height = 160 }: Props) {
  const maxVal = Math.max(...data.flatMap(d => [d.income, d.expense]), 1);

  return (
    <View style={styles.container}>
      <View style={[styles.chartArea, { height }]}>
        {data.map((bar, i) => {
          const incomeH = (bar.income / maxVal) * (height - 20);
          const expenseH = (bar.expense / maxVal) * (height - 20);
          return (
            <View key={i} style={styles.barGroup}>
              <View style={styles.barsRow}>
                <View style={styles.barWrapper}>
                  <View
                    style={[
                      styles.bar,
                      {
                        height: Math.max(incomeH, 2),
                        backgroundColor: bar.isCurrent ? colors.income : `${colors.income}60`,
                        borderRadius: 3,
                      },
                    ]}
                  />
                </View>
                <View style={styles.barWrapper}>
                  <View
                    style={[
                      styles.bar,
                      {
                        height: Math.max(expenseH, 2),
                        backgroundColor: bar.isCurrent ? colors.expense : `${colors.expense}60`,
                        borderRadius: 3,
                      },
                    ]}
                  />
                </View>
              </View>
              <Text
                style={[
                  styles.label,
                  bar.isCurrent && { color: colors.text, fontWeight: '600' },
                ]}
              >
                {bar.label}
              </Text>
            </View>
          );
        })}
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
  );
}

const styles = StyleSheet.create({
  container: { width: '100%' },
  chartArea: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    paddingHorizontal: spacing.sm,
  },
  barGroup: {
    flex: 1,
    alignItems: 'center',
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
  },
  barWrapper: {
    width: 10,
    justifyContent: 'flex-end',
  },
  bar: {
    width: 10,
  },
  label: {
    fontSize: fontSize.xs,
    color: colors.textTertiary,
    marginTop: 4,
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.lg,
    marginTop: spacing.md,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: fontSize.xs, color: colors.textSecondary },
});
