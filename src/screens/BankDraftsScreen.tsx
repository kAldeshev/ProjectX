import React, { useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet, Modal } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { SettingsHeader } from '../components/SettingsList';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { addDraft, BankDraft, draftToOperation, lookalike, useBankStore } from '../store/useBankStore';
import { getCategoryById, getExpenseCategories, getIncomeCategories } from '../data/categories';
import { hasRate, withSymbol } from '../utils/currency';
import { formatAmount } from '../utils/formatters';
import { haptic } from '../utils/haptics';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { RootStackParamList } from '../types';
import { tr, localeTag } from '../i18n';

/** Drafts from bank notifications: each is added, corrected in the full form, or skipped. */
export function BankDraftsScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const settings = useSettingsStore(s => s.settings);
  const accounts = useAccountsStore(s => s.accounts);
  const transactions = useTransactionsStore(s => s.transactions);
  const { drafts, remove, setCategory } = useBankStore();
  const [pickFor, setPickFor] = useState<BankDraft | null>(null);

  const edit = (d: BankDraft) => navigation.navigate('AddTransaction', {
    prefill: {
      type: d.type, categoryId: d.categoryId ?? undefined, accountId: d.accountId, toAccountId: d.toAccountId, date: d.date, note: d.note,
      amount: draftToOperation({ ...d, categoryId: d.categoryId ?? 'x' })?.amount ?? d.amount, bankDraft: d.id,
    },
  });
  const add = (d: BankDraft) => {
    if (d.type !== 'transfer' && !d.categoryId) { setPickFor(d); return; }
    if (addDraft(d)) haptic.success(); else edit(d);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Из уведомлений банка')} colors={colors} />
      {drafts.length === 0 ? (
        <View style={styles.empty}>
          <MaterialIcons name="notifications-none" size={56} color={colors.textTertiary} />
          <Text style={styles.emptyText}>{tr('Новых операций нет')}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          {drafts.map(d => {
            const cat = d.categoryId ? getCategoryById(d.categoryId) : undefined;
            const account = accounts.find(a => a.id === d.accountId);
            const to = accounts.find(a => a.id === d.toAccountId);
            const twin = lookalike(d, transactions);
            const color = d.type === 'income' ? colors.income : d.type === 'transfer' ? colors.transfer : colors.expense;
            return (
              <View key={d.id} style={styles.card}>
                <View style={styles.row}>
                  <Text style={styles.note} numberOfLines={2}>{d.note || d.bank}</Text>
                  <Text style={[styles.amount, { color }]}>
                    {d.type === 'income' ? '+' : d.type === 'expense' ? '−' : ''}
                    {formatAmount(d.amount, { ...withSymbol(settings, d.currency), showCents: settings.showCents || !Number.isInteger(d.amount) })}
                  </Text>
                </View>
                <Text style={styles.meta}>
                  {new Date(d.date).toLocaleString(localeTag(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  {' · '}{account?.name ?? '—'}{to ? ` → ${to.name}` : ''}
                </Text>
                {d.type !== 'transfer' && (
                  <TouchableOpacity style={styles.cat} onPress={() => setPickFor(d)} accessibilityRole="button">
                    <MaterialIcons name={(cat?.icon ?? 'help-outline') as any} size={18} color={cat?.color ?? colors.warning} />
                    <Text style={styles.catText}>{cat?.name ?? tr('Выберите категорию')}</Text>
                    <MaterialIcons name="arrow-drop-down" size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                )}
                {twin && <Text style={styles.warn}>{tr('Похоже, уже записана: {note}', { note: twin.note || getCategoryById(twin.categoryId)?.name || '—' })}</Text>}
                {!hasRate(d.currency, settings) && <Text style={styles.warn}>{tr('Нет курса валюты {currency}', { currency: d.currency })}</Text>}
                <Text style={styles.raw} numberOfLines={3}>{d.bank}: {d.raw}</Text>
                <View style={styles.actions}>
                  <TouchableOpacity style={styles.action} onPress={() => remove([d.id])} accessibilityRole="button">
                    <Text style={[styles.actionText, { color: colors.textSecondary }]}>{tr('Пропустить')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.action} onPress={() => edit(d)} accessibilityRole="button">
                    <Text style={styles.actionText}>{tr('Изменить')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.action, styles.actionMain]} onPress={() => add(d)} accessibilityRole="button">
                    <Text style={[styles.actionText, { color: colors.white }]}>{tr('Добавить')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
          {drafts.length > 1 && (
            <TouchableOpacity style={styles.skipAll} accessibilityRole="button"
              onPress={() => Alert.alert(tr('Пропустить все черновики?'), '', [
                { text: tr('Отмена'), style: 'cancel' },
                { text: tr('Пропустить все'), style: 'destructive', onPress: () => remove(drafts.map(d => d.id)) },
              ])}>
              <Text style={[styles.actionText, { color: colors.textSecondary }]}>{tr('Пропустить все')}</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}

      <Modal visible={!!pickFor} transparent animationType="fade" onRequestClose={() => setPickFor(null)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setPickFor(null)}>
          <View style={styles.sheet} onStartShouldSetResponder={() => true}>
            <Text style={styles.sheetTitle}>{tr('Категория')}</Text>
            <ScrollView>
              {(pickFor?.type === 'income' ? getIncomeCategories() : getExpenseCategories()).map(c => (
                <TouchableOpacity key={c.id} style={styles.option} onPress={() => { setCategory(pickFor!.id, c.id); setPickFor(null); }}>
                  <MaterialIcons name={c.icon as any} size={20} color={c.color} />
                  <Text style={styles.optionText}>{c.parentId ? `${getCategoryById(c.parentId)?.name ?? ''} · ${c.name}` : c.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    list: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, gap: 6 },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    note: { ...T.headline, color: colors.text, flex: 1 },
    amount: { ...T.headline, fontVariant: ['tabular-nums'] },
    meta: { ...T.footnote, color: colors.textSecondary },
    cat: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.cardAlt, borderRadius: radius.round, paddingHorizontal: spacing.sm + 2, paddingVertical: 6 },
    catText: { ...T.subhead, color: colors.text },
    warn: { ...T.footnote, color: colors.warning },
    raw: { fontSize: fontSize.xs, color: colors.textTertiary },
    actions: { flexDirection: 'row', gap: spacing.sm, marginTop: 4 },
    action: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm + 2, borderRadius: radius.round, backgroundColor: colors.cardAlt },
    actionMain: { backgroundColor: colors.primary },
    actionText: { fontSize: fontSize.sm, fontWeight: '600', color: colors.primary },
    skipAll: { alignItems: 'center', padding: spacing.sm },
    empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
    emptyText: { ...T.subhead, color: colors.textSecondary },
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: spacing.lg },
    sheet: { backgroundColor: colors.card, borderRadius: radius.lg, maxHeight: '75%', overflow: 'hidden' },
    sheetTitle: { ...T.headline, color: colors.text, padding: spacing.md, textAlign: 'center' },
    option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, minHeight: 46, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    optionText: { ...T.body, color: colors.text, flex: 1 },
  });
}
