import React, { useMemo } from 'react';
import { View, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { fontSize, spacing, radius } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { Transaction, AppSettings } from '../types';
import { formatAmount } from '../utils/formatters';
import { getCalendarDays, parseISO, isSameDay, isSameMonth, localDayKey, weekdayNames } from '../utils/dateUtils';
import { TransactionItem } from './TransactionItem';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { signedAmount } from '../utils/amounts';
import { tr, localeTag } from '../i18n';

type Nav = NativeStackNavigationProp<RootStackParamList>;


interface Props {
  currentMonth: Date;
  transactions: Transaction[];
  selectedDay: Date | null;
  onSelectDay: (d: Date) => void;
  settings: AppSettings;
  /** Shown on one account's page. */
  accountId?: string;
  /** Press handlers and the selection mark for each operation (choosing several operations). */
  itemProps?: (t: Transaction) => { onPress: () => void; onLongPress: () => void; selected?: boolean };
}

export function CalendarView({ currentMonth, transactions, selectedDay, onSelectDay, settings, accountId, itemProps }: Props) {
  const navigation = useNavigation<Nav>();
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const days = useMemo(() => getCalendarDays(currentMonth), [currentMonth]);

  const dailyMap = useMemo(() => {
    const map = new Map<string, { income: number; expense: number }>();
    for (const t of transactions) {
      const key = localDayKey(t.date);
      const existing = map.get(key) ?? { income: 0, expense: 0 };
      if (t.type === 'income') existing.income += signedAmount(t);
      else if (t.type === 'expense') existing.expense += signedAmount(t);
      map.set(key, existing);
    }
    return map;
  }, [transactions]);

  const selectedDayTransactions = useMemo(() => {
    if (!selectedDay) return [];
    return transactions
      .filter(t => isSameDay(parseISO(t.date), selectedDay))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [selectedDay, transactions]);

  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
      {/* Weekday headers */}
      <View style={styles.weekdaysRow}>
        {weekdayNames().map((w, i) => (
          <Text key={i} style={[styles.weekdayLabel, i >= 5 && styles.weekend]}>
            {w}
          </Text>
        ))}
      </View>

      {/* Calendar grid */}
      <View style={styles.grid}>
        {days.map((day, idx) => {
          const key = localDayKey(day);
          const data = dailyMap.get(key);
          const isCurrentMonth = isSameMonth(day, currentMonth);
          const isSelected = selectedDay ? isSameDay(day, selectedDay) : false;
          const isToday = isSameDay(day, new Date());
          const dayOfWeek = (day.getDay() + 6) % 7; // 0=Mon
          const isWeekend = dayOfWeek >= 5;

          return (
            <TouchableOpacity
              key={idx}
              style={[
                styles.dayCell,
                isSelected && styles.dayCellSelected,
              ]}
              onPress={() => onSelectDay(day)}
              activeOpacity={0.7}
            >
              <View style={[styles.dayNumWrap, isToday && styles.todayCircle]}>
                <Text style={[
                  styles.dayNum,
                  !isCurrentMonth && styles.dayNumOtherMonth,
                  isWeekend && isCurrentMonth && styles.dayNumWeekend,
                  isToday && styles.dayNumToday,
                ]}>
                  {day.getDate()}
                </Text>
              </View>
              {data && isCurrentMonth ? (
                <View style={styles.dayAmounts}>
                  {data.income > 0 && (
                    <Text style={[styles.dayAmt, { color: colors.income }]} numberOfLines={1}>
                      {formatAmountShort(data.income, settings.currencySymbol)}
                    </Text>
                  )}
                  {data.expense > 0 && (
                    <Text style={[styles.dayAmt, { color: colors.expense }]} numberOfLines={1}>
                      {formatAmountShort(data.expense, settings.currencySymbol)}
                    </Text>
                  )}
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Selected day transactions */}
      {selectedDay && selectedDayTransactions.length > 0 ? (
        <View style={styles.selectedDayTransactions}>
          <View style={styles.selectedDayHeader}>
            <Text style={styles.selectedDayTitle}>
              {selectedDay.toLocaleDateString(localeTag(), { day: 'numeric', month: 'long' })}
            </Text>
          </View>
          {selectedDayTransactions.map((t, i) => (
            <React.Fragment key={t.id}>
              <TransactionItem
                transaction={t}
                accountId={accountId}
                onPress={() => navigation.navigate('EditTransaction', { transactionId: t.id })}
                {...itemProps?.(t)}
              />
              {i < selectedDayTransactions.length - 1 && <View style={styles.separator} />}
            </React.Fragment>
          ))}
        </View>
      ) : selectedDay ? (
        <View style={styles.emptyDay}>
          <Text style={styles.emptyDayText}>{tr('Нет операций за этот день')}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

function formatAmountShort(amount: number, symbol: string): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(0)}K`;
  return `${Math.round(amount)}`;
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  weekdaysRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  weekend: { color: colors.expense },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.xs,
  },
  dayCell: {
    width: `${100 / 7}%`,
    minHeight: 56,
    paddingVertical: spacing.xs,
    paddingHorizontal: 1,
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  dayCellSelected: {
    backgroundColor: `${colors.primary}18`,
  },
  dayNumWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  todayCircle: {
    backgroundColor: colors.primary,
  },
  dayNum: {
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.text,
  },
  dayNumOtherMonth: { color: colors.textDisabled },
  dayNumWeekend: { color: colors.expense },
  dayNumToday: { color: colors.white },
  dayAmounts: { alignItems: 'center', marginTop: 2, gap: 1 },
  dayAmt: { fontSize: 9, fontWeight: '600' },
  selectedDayTransactions: {
    marginTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  selectedDayHeader: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
  },
  selectedDayTitle: {
    fontSize: fontSize.md,
    fontWeight: '700',
    color: colors.text,
  },
  separator: { height: 1, backgroundColor: colors.border, marginHorizontal: spacing.md },
  emptyDay: {
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyDayText: { fontSize: fontSize.sm, color: colors.textSecondary },
  });
}
