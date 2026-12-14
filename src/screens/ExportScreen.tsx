import React, { useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { Text } from '../components/AppText';
import { localDayKey } from '../utils/dateUtils';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { format, startOfMonth, endOfMonth, subMonths, startOfYear, endOfYear, parseISO } from 'date-fns';
import { Alert } from '../components/AppAlert';
import { DatePicker } from '../components/DatePicker';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { getExpenseCategories, getIncomeCategories } from '../data/categories';
import { exportTransactionsReport, splitCategory } from '../utils/report/appReport';
import { fontSize, spacing, radius, type as T } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { Category } from '../types';
import { tr } from '../i18n';

type Preset = 'month' | 'prev' | 'year' | 'all' | 'custom';
type TypeFilter = 'all' | 'expense' | 'income' | 'transfer';

const PRESETS: { key: Preset; label: string }[] = [
  { key: 'month', label: 'Этот месяц' },
  { key: 'prev', label: 'Прошлый месяц' },
  { key: 'year', label: 'Этот год' },
  { key: 'all', label: 'Всё время' },
  { key: 'custom', label: 'Свой период' },
];
const TYPES: { key: TypeFilter; label: string }[] = [
  { key: 'all', label: 'Все' }, { key: 'expense', label: 'Расходы' }, { key: 'income', label: 'Доходы' }, { key: 'transfer', label: 'Переводы' },
];

const iso = (d: Date) => format(d, 'yyyy-MM-dd');
const ru = (s: string) => format(parseISO(s), 'dd.MM.yyyy');

/** Excel export of operations with filters by period, type, account, category and subcategory. */
export function ExportScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation();
  const params = (useRoute().params ?? {}) as { from?: string; to?: string; accountId?: string };
  const transactions = useTransactionsStore(s => s.transactions);
  const accounts = useAccountsStore(s => s.accounts);
  useCategoriesStore(s => s.customCategories);   // re-render when categories change

  const [preset, setPreset] = useState<Preset>(params.from ? 'custom' : 'month');
  const [from, setFrom] = useState(params.from ?? iso(startOfMonth(new Date())));
  const [to, setTo] = useState(params.to ?? iso(endOfMonth(new Date())));
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const [type, setType] = useState<TypeFilter>('all');
  const [accountIds, setAccountIds] = useState<string[]>(params.accountId ? [params.accountId] : []);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [subIds, setSubIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const range = useMemo(() => {
    const now = new Date();
    switch (preset) {
      case 'month': return { from: iso(startOfMonth(now)), to: iso(endOfMonth(now)) };
      case 'prev': { const p = subMonths(now, 1); return { from: iso(startOfMonth(p)), to: iso(endOfMonth(p)) }; }
      case 'year': return { from: iso(startOfYear(now)), to: iso(endOfYear(now)) };
      case 'all': return { from: '', to: '' };
      default: return { from, to };
    }
  }, [preset, from, to]);

  const parents: Category[] = useMemo(() => {
    const all = [...getExpenseCategories(), ...getIncomeCategories()];
    const list = all.filter(c => !c.parentId && (type === 'all' || type === 'transfer' || c.type === type));
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, transactions]);
  const subs = useMemo(() => {
    const all = [...getExpenseCategories(), ...getIncomeCategories()];
    return all.filter(c => c.parentId && categoryIds.includes(c.parentId));
  }, [categoryIds]);

  const selected = useMemo(() => transactions.filter(t => {
    const d = localDayKey(t.date);
    if (range.from && d < range.from) return false;
    if (range.to && d > range.to) return false;
    if (type !== 'all' && t.type !== type) return false;
    if (accountIds.length && !accountIds.includes(t.accountId) && !(t.toAccountId && accountIds.includes(t.toAccountId))) return false;
    if (categoryIds.length) {
      const { parent, sub } = splitCategory(t.categoryId);
      if (!parent || !categoryIds.includes(parent.id)) return false;
      // Subcategories narrow only the categories they belong to.
      const chosenHere = subIds.filter(id => subs.find(s => s.id === id)?.parentId === parent.id);
      if (chosenHere.length && (!sub || !chosenHere.includes(sub.id))) return false;
    }
    return true;
  }), [transactions, range, type, accountIds, categoryIds, subIds, subs]);

  const toggle = (list: string[], set: (v: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter(x => x !== id) : [...list, id]);

  const describe = () => {
    const parts = [range.from ? `${ru(range.from)} – ${ru(range.to)}` : tr('всё время')];
    if (type !== 'all') parts.push(tr(TYPES.find(t => t.key === type)!.label).toLowerCase());
    if (accountIds.length) parts.push(tr('счета: {v0}', { v0: accountIds.map(id => accounts.find(a => a.id === id)?.name).join(', ') }));
    if (categoryIds.length) parts.push(tr('категории: {v0}', { v0: parents.filter(c => categoryIds.includes(c.id)).map(c => c.name).join(', ') }));
    if (subIds.length) parts.push(tr('подкатегории: {v0}', { v0: subs.filter(c => subIds.includes(c.id)).map(c => c.name).join(', ') }));
    return parts.join(' · ');
  };

  const handleExport = async () => {
    if (!selected.length) { Alert.alert(tr('Нет операций'), tr('Под выбранные фильтры не попала ни одна операция.')); return; }
    setBusy(true);
    try {
      await exportTransactionsReport(selected, describe());
    } catch (e: any) {
      Alert.alert(tr('Не удалось выгрузить'), e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const Chip = ({ label, active, onPress, color }: { label: string; active: boolean; onPress: () => void; color?: string }) => (
    <TouchableOpacity style={[styles.chip, active && styles.chipActive]} onPress={onPress}>
      {color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{tr('Выгрузка в Excel')}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.section}>{tr('Период')}</Text>
        <View style={styles.chips}>
          {PRESETS.map(p => <Chip key={p.key} label={tr(p.label)} active={preset === p.key} onPress={() => {
            if (p.key === 'custom' && preset !== 'custom' && range.from) { setFrom(range.from); setTo(range.to); }
            setPreset(p.key);
          }} />)}
        </View>
        {preset === 'custom' && (
          <View style={styles.dates}>
            <TouchableOpacity style={styles.dateBtn} onPress={() => setPicking('from')}>
              <Text style={styles.dateLabel}>{tr('С')}</Text>
              <Text style={styles.dateValue}>{ru(from)}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.dateBtn} onPress={() => setPicking('to')}>
              <Text style={styles.dateLabel}>{tr('По')}</Text>
              <Text style={styles.dateValue}>{ru(to)}</Text>
            </TouchableOpacity>
          </View>
        )}
        {preset !== 'custom' && range.from ? <Text style={styles.hint}>{ru(range.from)} – {ru(range.to)}</Text> : null}

        <Text style={styles.section}>{tr('Тип операций')}</Text>
        <View style={styles.chips}>
          {TYPES.map(t => <Chip key={t.key} label={tr(t.label)} active={type === t.key} onPress={() => { setType(t.key); setCategoryIds([]); setSubIds([]); }} />)}
        </View>

        <Text style={styles.section}>{tr('Счета')} {accountIds.length ? `(${accountIds.length})` : tr('— все')}</Text>
        <View style={styles.chips}>
          {accounts.map(a => <Chip key={a.id} label={a.name} color={a.color} active={accountIds.includes(a.id)} onPress={() => toggle(accountIds, setAccountIds, a.id)} />)}
        </View>

        {type !== 'transfer' && (
          <>
            <Text style={styles.section}>{tr('Категории')} {categoryIds.length ? `(${categoryIds.length})` : tr('— все')}</Text>
            <View style={styles.chips}>
              {parents.map(c => <Chip key={c.id} label={c.name} color={c.color} active={categoryIds.includes(c.id)} onPress={() => {
                toggle(categoryIds, setCategoryIds, c.id);
                setSubIds(ids => ids.filter(id => subs.find(s => s.id === id)?.parentId !== c.id));
              }} />)}
            </View>
          </>
        )}

        {subs.length > 0 && (
          <>
            <Text style={styles.section}>{tr('Подкатегории')} {subIds.length ? `(${subIds.length})` : tr('— все')}</Text>
            <View style={styles.chips}>
              {subs.map(c => <Chip key={c.id} label={`${parents.find(p => p.id === c.parentId)?.name ?? ''} › ${c.name}`} color={c.color}
                active={subIds.includes(c.id)} onPress={() => toggle(subIds, setSubIds, c.id)} />)}
            </View>
          </>
        )}

        <View style={styles.infoBox}>
          <MaterialIcons name="insert-chart-outlined" size={22} color={colors.primary} />
          <Text style={styles.infoText}>
            {tr('В файле: дашборд (факт и бюджет по категориям, динамика по месяцам, счета, дни недели, крупнейшие расходы, графики)')}
            {tr('с фильтрами по всем полям, лист «Операции» с исходной таблицей и лист «Бюджет».')}
          </Text>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.count}>{tr('Операций к выгрузке:')} {selected.length}</Text>
        <TouchableOpacity style={[styles.exportBtn, (!selected.length || busy) && { opacity: 0.5 }]} onPress={handleExport} disabled={busy}>
          {busy ? <ActivityIndicator color={colors.white} /> : <MaterialIcons name="file-download" size={20} color={colors.white} />}
          <Text style={styles.exportText}>{Platform.OS === 'web' ? tr('Скачать Excel') : tr('Выгрузить в Excel')}</Text>
        </TouchableOpacity>
      </View>

      {picking && (
        <DatePicker
          value={parseISO(picking === 'from' ? from : to)}
          onClose={d => {
            const which = picking;
            setPicking(null);
            if (!d) return;
            if (which === 'from') { setFrom(iso(d)); if (iso(d) > to) setTo(iso(d)); }
            else { setTo(iso(d)); if (iso(d) < from) setFrom(iso(d)); }
          }}
        />
      )}
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
    backBtn: { padding: spacing.xs, marginRight: spacing.sm },
    title: { flex: 1, ...T.title2, color: colors.text },
    scroll: { paddingHorizontal: spacing.lg, paddingBottom: 40 },
    section: { ...T.sectionHeader, color: colors.textSecondary, marginTop: spacing.lg, marginBottom: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: 7, borderRadius: radius.round, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.card },
    chipActive: { borderColor: colors.primary, backgroundColor: colors.primary + '22' },
    chipText: { fontSize: fontSize.sm, color: colors.text },
    chipTextActive: { color: colors.primary, fontWeight: '700' },
    dot: { width: 8, height: 8, borderRadius: 4 },
    dates: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
    dateBtn: { flex: 1, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
    dateLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
    dateValue: { fontSize: fontSize.md, color: colors.text, fontWeight: '600', marginTop: 2 },
    hint: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: spacing.sm },
    infoBox: { flexDirection: 'row', gap: spacing.sm, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, marginTop: spacing.xl },
    infoText: { flex: 1, fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 19 },
    footer: { padding: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: spacing.sm },
    count: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center' },
    exportBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.md },
    exportText: { color: colors.white, fontSize: fontSize.md, fontWeight: '700' },
  });
}
