import React, { useMemo } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Text } from './AppText';
import { AppSettings, RootStackParamList, Transaction } from '../types';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { subscriptionCandidates, subscriptionStates, subscriptionTotals } from '../utils/subscriptions';
import { formatAmount } from '../utils/formatters';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, type as T } from '../theme';
import { tr, localeTag } from '../i18n';

/** Subscriptions at a glance in «Аналитика». */
export function SubscriptionsCard({ transactions, settings }: { transactions: Transaction[]; settings: AppSettings }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const cats = useCategoriesStore(s => s.customCategories);
  const states = useMemo(() => subscriptionStates(transactions, settings), [transactions, settings]);
  const suggested = useMemo(() => subscriptionCandidates(transactions, settings).length, [transactions, settings, cats]);
  const totals = subscriptionTotals(states);
  const near = states.find(s => !s.stopped);
  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.7} onPress={() => navigation.navigate('Subscriptions')} accessibilityRole="button">
      <View style={styles.head}>
        <Text style={styles.title}>{tr('Подписки')}{totals.active ? ` · ${totals.active}` : ''}</Text>
        <MaterialIcons name="chevron-right" size={22} color={colors.textTertiary} />
      </View>
      {states.length > 0 && (
        <Text style={styles.value}>{tr('{month} в месяц · {year} в год', { month: formatAmount(totals.month, settings), year: formatAmount(totals.year, settings) })}</Text>
      )}
      {near?.next && (
        <Text style={styles.sub}>{tr('Ближайшее списание: {name}, {date}', { name: near.name, date: near.next.toLocaleDateString(localeTag(), { day: 'numeric', month: 'long' }) })}</Text>
      )}
      {!states.length && !suggested && <Text style={styles.sub}>{tr('Пока не найдены. Нажмите, чтобы узнать, как их добавить.')}</Text>}
      {suggested > 0 && <Text style={[styles.sub, { color: colors.primary }]}>{tr('Похоже на подписку: {count}. Проверьте', { count: suggested })}</Text>}
    </TouchableOpacity>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    card: { marginHorizontal: spacing.md, marginTop: spacing.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, gap: 4 },
    head: { flexDirection: 'row', alignItems: 'center' },
    title: { ...T.sectionHeader, color: colors.textSecondary, flex: 1 },
    value: { ...T.body, color: colors.text, fontWeight: '600' },
    sub: { ...T.footnote, color: colors.textSecondary },
  });
}
