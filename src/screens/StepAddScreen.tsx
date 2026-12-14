// Step-by-step entry: one question per screen (type and date → category → account → amount →
// note and details), with the user's most frequent categories, amounts and notes laid out as buttons.
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { padBottom } from '../utils/insets';
import { View, TouchableOpacity, ScrollView, StyleSheet, TextInput, Modal, Platform } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { addDays, format, isAfter, isSameDay, startOfDay, startOfWeek } from 'date-fns';
import { ru } from 'date-fns/locale';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { getCategoryById, getExpenseCategories, getIncomeCategories } from '../data/categories';
import { Category, TransactionType } from '../types';
import { DatePicker } from '../components/DatePicker';
import { NumpadPanel, numpadNext, safeEvalExpr } from './AddTransactionScreen';
import { formatAmount } from '../utils/formatters';
import { withSymbol } from '../utils/currency';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { fontSize, spacing, radius } from '../theme';
import { trackAdd } from '../utils/usage';
import { tr, dateLocale } from '../i18n';
import { weekdayNames } from '../utils/dateUtils';
import { haptic } from '../utils/haptics';

type StepKey = 'type' | 'category' | 'account' | 'toAccount' | 'amount' | 'note' | 'confirm';

const STEP_TITLES: Record<StepKey, string> = {
  type: 'Что и когда?',
  category: 'Категория',
  account: 'Счёт',
  toAccount: 'Счёт зачисления',
  amount: 'Сумма',
  note: 'Заметка и детали',
  confirm: 'Проверьте и сохраните',
};

// Vertical offsets that make a row of buttons look scattered rather than lined up.
const OFFSETS = [0, 16, 6, 22, 10, 2, 18, 8];

/** Most frequent values first. */
function byFrequency<T>(items: T[], key: (t: T) => string | undefined | null): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const it of items) {
    const k = key(it);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].map(([k, count]) => ({ key: k, count })).sort((a, b) => b.count - a.count);
}

export function StepAddScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const params = (useRoute().params ?? {}) as { accountId?: string };
  const transactions = useTransactionsStore(s => s.transactions);
  const addTransaction = useTransactionsStore(s => s.add);
  const accounts = useAccountsStore(s => s.accounts);
  const settings = useSettingsStore(s => s.settings);

  const [type, setType] = useState<TransactionType>('expense');
  const [date, setDate] = useState(new Date());
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState(params.accountId ?? '');
  const [toAccountId, setToAccountId] = useState('');
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  const [detail, setDetail] = useState('');

  const [stepKey, setStepKey] = useState<StepKey>('type');
  const [reachedConfirm, setReachedConfirm] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [showAllCats, setShowAllCats] = useState(false);
  const [numpadOpen, setNumpadOpen] = useState(false);
  const [numpadValue, setNumpadValue] = useState('');
  const detailRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const steps: StepKey[] = type === 'transfer'
    ? ['type', 'account', 'toAccount', 'amount', 'note', 'confirm']
    : ['type', 'category', 'account', 'amount', 'note', 'confirm'];
  const stepIndex = steps.indexOf(stepKey);
  const typeColor = type === 'income' ? colors.income : type === 'expense' ? colors.expense : colors.transfer;

  const goTo = (k: StepKey) => {
    if (k === 'confirm') setReachedConfirm(true);
    setStepKey(k);
  };
  // After a change made from the final check, return straight to it.
  const next = (from: StepKey = stepKey) => {
    if (reachedConfirm) return goTo('confirm');
    goTo(steps[steps.indexOf(from) + 1] ?? 'confirm');
  };
  const back = () => {
    if (stepIndex <= 0) navigation.goBack();
    else setStepKey(steps[stepIndex - 1]);
  };

  // ── Data for the buttons ──
  const ofType = useMemo(() => transactions.filter(t => t.type === type), [transactions, type]);
  const categories = useMemo(
    () => (type === 'income' ? getIncomeCategories() : type === 'expense' ? getExpenseCategories() : []),
    [type, transactions],
  );
  const frequentCats = useMemo(() => {
    const visible = new Map(categories.map(c => [c.id, c]));
    const used = byFrequency(ofType, t => t.categoryId).filter(f => visible.has(f.key)).slice(0, 12);
    const list: { cat: Category; count: number }[] = used.map(f => ({ cat: visible.get(f.key)!, count: f.count }));
    // Little history yet: fill up with the main categories.
    for (const c of categories) {
      if (list.length >= 8) break;
      if (!c.parentId && !list.some(l => l.cat.id === c.id)) list.push({ cat: c, count: 0 });
    }
    return list;
  }, [categories, ofType]);

  const accountUse = useMemo(() => new Map(byFrequency(transactions, t => t.accountId).map(f => [f.key, f.count])), [transactions]);
  const sortedAccounts = useMemo(
    () => [...accounts].sort((a, b) => (accountUse.get(b.id) ?? 0) - (accountUse.get(a.id) ?? 0)),
    [accounts, accountUse],
  );

  // Amounts and notes of this category when there is enough history, else of this type.
  const scoped = useMemo(() => {
    const inCat = categoryId ? ofType.filter(t => t.categoryId === categoryId) : [];
    return inCat.length >= 3 ? inCat : ofType;
  }, [ofType, categoryId]);
  const frequentAmounts = useMemo(
    () => byFrequency(scoped, t => (t.amount > 0 ? String(t.amount) : null)).slice(0, 10)
      .map(f => ({ value: Number(f.key), count: f.count })).sort((a, b) => a.value - b.value),
    [scoped],
  );
  const frequentNotes = useMemo(() => {
    const own = byFrequency(scoped, t => t.note?.trim()).slice(0, 10);
    if (own.length >= 3 || scoped === ofType) return own;
    const more = byFrequency(ofType, t => t.note?.trim()).filter(f => !own.some(o => o.key === f.key));
    return [...own, ...more].slice(0, 10);
  }, [scoped, ofType]);

  // ── Actions ──
  // The first step asks both: the type is only marked, picking the day moves on.
  const chooseType = (t: TransactionType) => {
    if (t === type) return;
    haptic.key();
    setType(t);
    const cat = getCategoryById(categoryId);
    if (t === 'transfer' || (cat && cat.type !== t)) setCategoryId('');
    if (t !== 'transfer') setToAccountId('');
    // The steps differ between types: check the new ones again from the start.
    if (reachedConfirm) setReachedConfirm(false);
  };
  const chooseDate = (d: Date) => {
    const now = new Date();
    const picked = new Date(d);
    picked.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), 0);
    setDate(picked);
    next('type');
  };
  const chooseCategory = (id: string) => { setCategoryId(id); setShowAllCats(false); next('category'); };
  const chooseAccount = (id: string) => {
    setAccountId(id);
    if (toAccountId === id) setToAccountId('');
    next('account');
  };
  const chooseToAccount = (id: string) => { setToAccountId(id); next('toAccount'); };
  const chooseAmount = (v: number) => { setAmount(v); next('amount'); };

  const openNumpad = () => {
    // On a computer Enter would otherwise press the focused «Ввести сумму» button again.
    if (Platform.OS === 'web') (document.activeElement as HTMLElement | null)?.blur?.();
    setNumpadValue(amount > 0 ? String(amount) : '');
    setNumpadOpen(true);
  };
  const onNumpadKey = useCallback((key: string) => {
    haptic.key();
    if (key === tr('Готово')) {
      setNumpadValue(prev => {
        const v = parseFloat(safeEvalExpr(prev)) || 0;
        if (v > 0) {
          setNumpadOpen(false);
          setTimeout(() => chooseAmountRef.current(v), 0);
        }
        return prev;
      });
      return;
    }
    setNumpadValue(prev => numpadNext(prev, key));
  }, []);
  const chooseAmountRef = useRef(chooseAmount);
  chooseAmountRef.current = chooseAmount;

  const missing = [
    type !== 'transfer' && !categoryId && tr('категорию'),
    !accountId && tr('счёт'),
    type === 'transfer' && !toAccountId && tr('счёт зачисления'),
    !(amount > 0) && tr('сумму'),
  ].filter(Boolean) as string[];

  const save = () => {
    if (missing.length) return;
    haptic.success();
    trackAdd('step');
    addTransaction({
      type,
      amount,
      categoryId: type === 'transfer' ? '' : categoryId,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      note: note.trim(),
      detail: detail.trim(),
      date: date.toISOString(),
      tags: [],
      recurring: 'none',
      createdAt: new Date().toISOString(),
    });
    navigation.goBack();
  };

  // ── Rendering helpers ──
  const accountName = (id: string) => accounts.find(a => a.id === id)?.name ?? '—';
  const catLabel = (c?: Category) => {
    if (!c) return '—';
    const parent = c.parentId ? getCategoryById(c.parentId) : undefined;
    return parent ? `${parent.name} · ${c.name}` : c.name;
  };
  const dateLabel = (d: Date) => {
    const today = startOfDay(new Date());
    if (isSameDay(d, today)) return tr('Сегодня');
    if (isSameDay(d, addDays(today, -1))) return tr('Вчера');
    if (isSameDay(d, addDays(today, -2))) return tr('Позавчера');
    return format(d, 'd MMMM, EEEEEE', { locale: dateLocale() });
  };
  const typeLabel = type === 'income' ? tr('Доход') : type === 'expense' ? tr('Расход') : tr('Перевод');

  const summary: { key: StepKey; icon: string; text: string }[] = [
    { key: 'type', icon: 'swap-vert', text: typeLabel },
    { key: 'type', icon: 'event', text: dateLabel(date) },
    ...(type !== 'transfer' && categoryId ? [{ key: 'category' as StepKey, icon: 'category', text: catLabel(getCategoryById(categoryId)) }] : []),
    ...(accountId ? [{ key: 'account' as StepKey, icon: 'account-balance-wallet', text: accountName(accountId) }] : []),
    ...(type === 'transfer' && toAccountId ? [{ key: 'toAccount' as StepKey, icon: 'east', text: accountName(toAccountId) }] : []),
    ...(amount > 0 ? [{ key: 'amount' as StepKey, icon: 'payments', text: formatAmount(amount, settings) }] : []),
    ...(note.trim() ? [{ key: 'note' as StepKey, icon: 'notes', text: note.trim() }] : []),
  ];

  const Bubble = ({ label, sub, icon, color, size, selected, onPress, offset }: {
    label: string; sub?: string; icon?: string; color: string; size: 0 | 1 | 2; selected?: boolean; onPress: () => void; offset: number;
  }) => (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      style={[
        styles.bubble,
        size === 2 ? styles.bubbleL : size === 1 ? styles.bubbleM : styles.bubbleS,
        { backgroundColor: `${color}22`, borderColor: selected ? color : `${color}55`, marginTop: offset },
        selected && { borderWidth: 2.5 },
      ]}
    >
      {icon ? <MaterialIcons name={icon as any} size={size === 2 ? 22 : size === 1 ? 19 : 16} color={color} /> : null}
      <View style={{ flexShrink: 1 }}>
        {sub ? <Text style={styles.bubbleSub} numberOfLines={1}>{sub}</Text> : null}
        <Text style={[styles.bubbleText, size === 2 && styles.bubbleTextL, size === 0 && styles.bubbleTextS]} numberOfLines={1}>{label}</Text>
      </View>
    </TouchableOpacity>
  );

  /** A box like «С какого счёта?» in voice input: the question, then the choices as small chips. */
  const AskBox = ({ icon, question, hint, children }: { icon: string; question: string; hint?: string; children: React.ReactNode }) => (
    <View style={styles.askBox}>
      <View style={styles.askHeader}>
        <MaterialIcons name={icon as any} size={20} color={colors.primary} />
        <Text style={styles.askTitle}>{question}</Text>
      </View>
      {hint ? <Text style={styles.askHint}>{hint}</Text> : null}
      <View style={styles.askChips}>{children}</View>
    </View>
  );
  const AskChip = ({ label, sub, color, selected, onPress }: { label: string; sub?: string; color: string; selected: boolean; onPress: () => void }) => (
    <TouchableOpacity style={[styles.askChip, selected && { borderColor: typeColor }]} onPress={onPress} activeOpacity={0.75}
      accessibilityRole="button" accessibilityState={{ selected }}>
      <View style={[styles.catDot, { backgroundColor: color }]} />
      <Text style={[styles.askChipText, selected && { fontWeight: '700' }]} numberOfLines={1}>{label}</Text>
      {sub ? <Text style={styles.askChipSub} numberOfLines={1}>{sub}</Text> : null}
    </TouchableOpacity>
  );

  // ── Steps ──
  const renderStep = () => {
    switch (stepKey) {
      case 'type': {
        const today = startOfDay(new Date());
        const quick = [[tr('Сегодня'), 0], [tr('Вчера'), -1], [tr('Позавчера'), -2]] as const;
        const weekStart = startOfWeek(today, { weekStartsOn: 1 });
        return (
          <View style={{ gap: spacing.md }}>
            <View style={styles.typeRow}>
              {([
                ['expense', tr('Расход'), 'trending-down', colors.expense, tr('Покупка, оплата, трата')],
                ['income', tr('Доход'), 'trending-up', colors.income, tr('Зарплата, подарок, возврат')],
                ['transfer', tr('Перевод'), 'swap-horiz', colors.transfer, tr('Между своими счетами')],
              ] as const).map(([t, label, icon, color, hint]) => {
                const sel = type === t;
                return (
                  <TouchableOpacity
                    key={t}
                    style={[styles.typeBtn, { borderColor: sel ? color : colors.border, backgroundColor: sel ? `${color}26` : `${color}0D` }]}
                    onPress={() => chooseType(t)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sel }}
                    accessibilityHint={hint}
                  >
                    <View style={[styles.typeIcon, { backgroundColor: sel ? color : `${color}55` }]}>
                      <MaterialIcons name={icon} size={20} color="#fff" />
                    </View>
                    <Text style={[styles.typeLabel, { color: sel ? color : colors.text }]} numberOfLines={1}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.groupTitle}>{tr('Когда?')}</Text>
            <View style={styles.dayRow}>
              {quick.map(([label, shift]) => {
                const d = addDays(today, shift);
                const sel = isSameDay(d, date);
                return (
                  <TouchableOpacity key={label} style={[styles.dayBtn, styles.dayBtnBig, sel && styles.daySel]} onPress={() => chooseDate(d)}>
                    <Text style={[styles.dayLabel, sel && styles.dayLabelSel]}>{label}</Text>
                    <Text style={[styles.dayNum, sel && styles.dayLabelSel]}>{format(d, 'd MMM', { locale: dateLocale() })}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={styles.dayRow}>
              {weekdayNames().map((wd, i) => {
                const d = addDays(weekStart, i);
                const future = isAfter(d, today);
                const sel = isSameDay(d, date);
                return (
                  <TouchableOpacity
                    key={wd}
                    disabled={future}
                    style={[styles.dayBtn, styles.dayBtnSmall, sel && styles.daySel, future && styles.dayFuture, isSameDay(d, today) && !sel && styles.dayToday]}
                    onPress={() => chooseDate(d)}
                  >
                    <Text style={[styles.dayLabel, styles.dayLabelSmall, sel && styles.dayLabelSel, future && styles.dayFutureText]}>{wd}</Text>
                    <Text style={[styles.dayNum, sel && styles.dayLabelSel, future && styles.dayFutureText]}>{format(d, 'd')}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TouchableOpacity style={styles.calendarBtn} onPress={() => setShowCalendar(true)} activeOpacity={0.8}>
              <MaterialIcons name="calendar-month" size={24} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.calendarTitle}>{tr('Выбрать в календаре')}</Text>
                <Text style={styles.calendarSub}>{tr('Сейчас:')} {format(date, 'd MMMM yyyy, EEEE', { locale: dateLocale() })}</Text>
              </View>
            </TouchableOpacity>
          </View>
        );
      }

      case 'category':
        return (
          <View style={{ gap: spacing.md }}>
            <AskBox icon="category" question={tr('К какой категории отнести?')}
              hint={ofType.length ? tr('Ваши частые категории') : tr('Основные категории')}>
              {frequentCats.map(({ cat }) => {
                const parent = cat.parentId ? getCategoryById(cat.parentId) : undefined;
                return (
                  <AskChip
                    key={cat.id}
                    label={parent ? `${parent.name} › ${cat.name}` : cat.name}
                    color={cat.color || parent?.color || colors.primary}
                    selected={cat.id === categoryId}
                    onPress={() => chooseCategory(cat.id)}
                  />
                );
              })}
            </AskBox>
            <TouchableOpacity style={styles.outlineBtn} onPress={() => setShowAllCats(true)}>
              <MaterialIcons name="list" size={20} color={colors.text} />
              <Text style={styles.outlineBtnText}>{tr('Все категории')}</Text>
            </TouchableOpacity>
          </View>
        );

      case 'account':
      case 'toAccount': {
        const list = stepKey === 'toAccount' ? sortedAccounts.filter(a => a.id !== accountId) : sortedAccounts;
        const current = stepKey === 'toAccount' ? toAccountId : accountId;
        if (!list.length) return <Text style={styles.hint}>{tr('Нет других счетов. Добавьте счёт во вкладке «Счета».')}</Text>;
        // Money goes out of the account for an expense and a transfer, comes in for an income.
        const into = stepKey === 'toAccount' || type === 'income';
        return (
          <AskBox icon="account-balance-wallet" question={into ? tr('На какой счёт?') : tr('С какого счёта?')} hint={tr('Выберите:')}>
            {list.map(a => (
              <AskChip
                key={a.id}
                label={a.name}
                sub={formatAmount(a.balance, withSymbol(settings, a.currency))}
                color={a.color || colors.primary}
                selected={a.id === current}
                onPress={() => (stepKey === 'toAccount' ? chooseToAccount(a.id) : chooseAccount(a.id))}
              />
            ))}
          </AskBox>
        );
      }

      case 'amount': {
        const maxCount = Math.max(1, ...frequentAmounts.map(f => f.count));
        return (
          <View style={{ gap: spacing.lg }}>
            <TouchableOpacity style={styles.amountBox} onPress={openNumpad} activeOpacity={0.8}>
              <Text style={[styles.amountValue, { color: amount > 0 ? typeColor : colors.textTertiary }]} numberOfLines={1} adjustsFontSizeToFit>
                {amount > 0 ? formatAmount(amount, settings) : `0 ${settings.currencySymbol}`}
              </Text>
              <View style={[styles.calcBtn, { backgroundColor: typeColor }]}>
                <MaterialIcons name="calculate" size={22} color="#fff" />
                <Text style={styles.calcBtnText}>{tr('Ввести сумму')}</Text>
              </View>
            </TouchableOpacity>
            {frequentAmounts.length > 0 && (
              <>
                <Text style={styles.hint}>{tr('Частые суммы — от меньшей к большей')}</Text>
                <View style={styles.cloud}>
                  {frequentAmounts.map((f, i) => (
                    <Bubble
                      key={f.value}
                      label={formatAmount(f.value, settings)}
                      color={typeColor}
                      size={f.count / maxCount > 0.6 ? 2 : f.count / maxCount > 0.3 ? 1 : 0}
                      selected={f.value === amount}
                      offset={OFFSETS[i % OFFSETS.length]}
                      onPress={() => chooseAmount(f.value)}
                    />
                  ))}
                </View>
              </>
            )}
            {amount > 0 && <PrimaryButton label={tr('Далее')} color={typeColor} onPress={() => next('amount')} styles={styles} />}
          </View>
        );
      }

      case 'note':
        return (
          <View style={{ gap: spacing.md }}>
            <TextInput
              style={styles.input}
              value={note}
              onChangeText={setNote}
              placeholder={tr('Напишите заметку…')}
              placeholderTextColor={colors.textTertiary}
              returnKeyType="next"
              onSubmitEditing={() => detailRef.current?.focus()}
              submitBehavior="submit"
            />
            {frequentNotes.length > 0 && (
              <>
                <Text style={[styles.hint, { textAlign: 'left' }]}>{tr('Частые заметки')}</Text>
                <View style={styles.chips}>
                  {frequentNotes.map(f => (
                    <TouchableOpacity key={f.key} style={[styles.chip, note.trim() === f.key && { borderColor: typeColor }]} onPress={() => setNote(note.trim() === f.key ? '' : f.key)}>
                      <Text style={styles.chipText} numberOfLines={1}>{f.key}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
            <Text style={styles.groupTitle}>{tr('Детали')}</Text>
            <TextInput
              ref={detailRef}
              style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
              value={detail}
              onChangeText={setDetail}
              placeholder={tr('Например, состав покупки или номер чека…')}
              placeholderTextColor={colors.textTertiary}
              multiline
            />
            <View style={styles.rowBtns}>
              <TouchableOpacity style={[styles.outlineBtn, { flex: 1 }]} onPress={() => { setNote(''); setDetail(''); next('note'); }}>
                <Text style={styles.outlineBtnText}>{tr('Пропустить')}</Text>
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <PrimaryButton label={tr('Далее')} color={typeColor} onPress={() => next('note')} disabled={!note.trim() && !detail.trim()} styles={styles} />
              </View>
            </View>
          </View>
        );

      case 'confirm': {
        const rows: { key: StepKey; label: string; value: string; empty?: boolean }[] = [
          { key: 'type', label: tr('Тип'), value: typeLabel },
          { key: 'type', label: tr('Дата'), value: format(date, 'd MMMM yyyy, EEEE', { locale: dateLocale() }) },
          ...(type !== 'transfer' ? [{ key: 'category' as StepKey, label: tr('Категория'), value: categoryId ? catLabel(getCategoryById(categoryId)) : tr('не выбрана'), empty: !categoryId }] : []),
          { key: 'account', label: type === 'transfer' ? tr('Со счёта') : tr('Счёт'), value: accountId ? accountName(accountId) : tr('не выбран'), empty: !accountId },
          ...(type === 'transfer' ? [{ key: 'toAccount' as StepKey, label: tr('На счёт'), value: toAccountId ? accountName(toAccountId) : tr('не выбран'), empty: !toAccountId }] : []),
          { key: 'amount', label: tr('Сумма'), value: amount > 0 ? formatAmount(amount, settings) : tr('не указана'), empty: !(amount > 0) },
          { key: 'note', label: tr('Заметка'), value: note.trim() || '—' },
          { key: 'note', label: tr('Детали'), value: detail.trim() || '—' },
        ];
        return (
          <View style={{ gap: spacing.lg }}>
            <View style={styles.confirmCard}>
              {rows.map((r, i) => (
                <TouchableOpacity key={r.label} style={[styles.confirmRow, i > 0 && styles.confirmRowBorder]} onPress={() => setStepKey(r.key)}>
                  <Text style={styles.confirmLabel}>{r.label}</Text>
                  <Text style={[styles.confirmValue, r.key === 'amount' && !r.empty && { color: typeColor, fontWeight: '700' }, r.empty && { color: colors.expense }]} numberOfLines={2}>
                    {r.value}
                  </Text>
                  <MaterialIcons name="edit" size={16} color={colors.textTertiary} />
                </TouchableOpacity>
              ))}
            </View>
            {missing.length > 0 && <Text style={[styles.hint, { color: colors.expense }]}>{tr('Укажите')} {missing.join(', ')}</Text>}
            <PrimaryButton label={tr('Сохранить')} icon="check" color={typeColor} onPress={save} disabled={missing.length > 0} styles={styles} />
          </View>
        );
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <View style={styles.header}>
        <TouchableOpacity hitSlop={8} onPress={back} style={styles.headerBtn} accessibilityLabel={tr('Назад')}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tr('Пошаговый ввод')}</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn} accessibilityLabel={tr('Закрыть')}>
          <MaterialIcons name="close" size={24} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <View style={styles.progress}>
        {steps.map((k, i) => (
          <View key={k} style={[styles.progressSeg, { backgroundColor: i <= stepIndex ? typeColor : colors.border }]} />
        ))}
      </View>

      {summary.length > 0 && stepKey !== 'confirm' && stepKey !== 'type' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.summaryScroll} contentContainerStyle={styles.summaryRow}>
          {summary.map(s => (
            <TouchableOpacity key={`${s.key}-${s.icon}`} style={[styles.summaryChip, s.key === stepKey && { borderColor: typeColor }]} onPress={() => setStepKey(s.key)}>
              <MaterialIcons name={s.icon as any} size={14} color={colors.textSecondary} />
              <Text style={styles.summaryText} numberOfLines={1}>{s.text}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.stepNum}>{tr('Шаг')} {stepIndex + 1} {tr('из')} {steps.length}</Text>
        <Text style={styles.stepTitle}>{tr(STEP_TITLES[stepKey])}</Text>
        {renderStep()}
      </KeyboardAwareScrollView>

      {showCalendar && (
        <DatePicker value={date} onClose={d => { setShowCalendar(false); if (d) chooseDate(d); }} />
      )}

      <Modal visible={showAllCats} transparent animationType="slide" onRequestClose={() => setShowAllCats(false)}>
        <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={() => setShowAllCats(false)}>
          <View style={[styles.sheet, padBottom(styles.sheet, insets.bottom)]} onStartShouldSetResponder={() => true}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{tr('Все категории')}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Закрыть')} hitSlop={8} onPress={() => setShowAllCats(false)}>
                <MaterialIcons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}>
              {categories.filter(c => !c.parentId).map(p => {
                const subs = categories.filter(c => c.parentId === p.id);
                return (
                  <View key={p.id} style={styles.allCatBlock}>
                    <TouchableOpacity style={styles.allCatRow} onPress={() => chooseCategory(p.id)}>
                      <View style={[styles.allCatIcon, { backgroundColor: `${p.color}22` }]}>
                        <MaterialIcons name={p.icon as any} size={18} color={p.color} />
                      </View>
                      <Text style={[styles.allCatName, p.id === categoryId && { color: typeColor }]}>{p.name}</Text>
                    </TouchableOpacity>
                    {subs.length > 0 && (
                      <View style={[styles.chips, { paddingLeft: 44 }]}>
                        {subs.map(sc => (
                          <TouchableOpacity key={sc.id} style={[styles.chip, sc.id === categoryId && { borderColor: typeColor }]} onPress={() => chooseCategory(sc.id)}>
                            <Text style={styles.chipText}>{sc.name}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={numpadOpen} transparent animationType="slide" onRequestClose={() => setNumpadOpen(false)}>
        <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={() => setNumpadOpen(false)}>
          <View style={[styles.sheet, padBottom(styles.sheet, insets.bottom)]} onStartShouldSetResponder={() => true}>
            <NumpadPanel value={numpadValue} onKey={onNumpadKey} currency={settings.currency} onCurrencyChange={() => {}} typeColor={typeColor} />
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

function PrimaryButton({ label, icon, color, onPress, disabled, styles }: {
  label: string; icon?: string; color: string; onPress: () => void; disabled?: boolean; styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: color }, disabled && { opacity: 0.4 }]} onPress={onPress} disabled={disabled}>
      {icon ? <MaterialIcons name={icon as any} size={20} color="#fff" /> : null}
      <Text style={styles.primaryBtnText}>{label}</Text>
    </TouchableOpacity>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
    headerBtn: { padding: spacing.sm },
    headerTitle: { flex: 1, textAlign: 'center', fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
    progress: { flexDirection: 'row', gap: 4, paddingHorizontal: spacing.lg },
    progressSeg: { flex: 1, height: 4, borderRadius: 2 },
    summaryScroll: { flexGrow: 0, marginTop: spacing.sm },
    summaryRow: { paddingHorizontal: spacing.lg, gap: spacing.xs },
    summaryChip: {
      flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 200,
      paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.round,
      backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    },
    summaryText: { fontSize: fontSize.xs, color: colors.text, flexShrink: 1 },
    body: { padding: spacing.lg, paddingBottom: spacing.xl * 2, gap: spacing.sm },
    stepNum: { fontSize: fontSize.xs, color: colors.textTertiary, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
    stepTitle: { fontSize: fontSize.h2, fontWeight: '700', color: colors.text, marginBottom: spacing.sm },
    hint: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center' },
    groupTitle: { fontSize: fontSize.xs, color: colors.textSecondary, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: -spacing.sm },

    typeRow: { flexDirection: 'row', gap: spacing.xs },
    typeBtn: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: spacing.md, paddingHorizontal: spacing.xs, borderRadius: radius.lg, borderWidth: 1.5 },
    typeIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
    typeLabel: { fontSize: fontSize.md, fontWeight: '700' },

    calendarBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card },
    calendarTitle: { fontSize: fontSize.md, fontWeight: '700', color: colors.text },
    calendarSub: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
    dayRow: { flexDirection: 'row', gap: spacing.xs },
    dayBtn: { flex: 1, alignItems: 'center', borderRadius: radius.lg, backgroundColor: colors.card, borderWidth: 1.5, borderColor: 'transparent' },
    dayBtnBig: { paddingVertical: spacing.md },
    dayBtnSmall: { paddingVertical: spacing.sm },
    daySel: { borderColor: colors.primary, backgroundColor: colors.primaryBg },
    dayToday: { borderColor: colors.border },
    dayFuture: { opacity: 0.3 },
    dayFutureText: { textDecorationLine: 'line-through' },
    dayLabel: { fontSize: fontSize.md, fontWeight: '700', color: colors.text },
    dayLabelSel: { color: colors.primary },
    dayLabelSmall: { fontSize: fontSize.sm },
    dayNum: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },

    // Same look as the question box of voice input («С какого счёта?»).
    askBox: { backgroundColor: colors.primary + '14', borderWidth: 1, borderColor: colors.primary + '55', borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
    askHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    askTitle: { flex: 1, fontSize: fontSize.md, fontWeight: '700', color: colors.text },
    askHint: { fontSize: fontSize.sm, color: colors.textSecondary },
    askChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
    askChip: {
      flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', backgroundColor: colors.card, borderRadius: radius.round,
      paddingHorizontal: spacing.md, paddingVertical: 6, borderWidth: 1.5, borderColor: 'transparent',
    },
    askChipText: { fontSize: fontSize.sm, color: colors.text, flexShrink: 1 },
    askChipSub: { fontSize: fontSize.xs, color: colors.textSecondary },
    catDot: { width: 10, height: 10, borderRadius: 5 },

    cloud: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-start', columnGap: spacing.sm, rowGap: spacing.xs, paddingBottom: spacing.md },
    bubble: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radius.round, borderWidth: 1.5, maxWidth: '100%' },
    bubbleL: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
    bubbleM: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
    bubbleS: { paddingHorizontal: spacing.md - 2, paddingVertical: spacing.sm - 2 },
    bubbleText: { fontSize: fontSize.md, fontWeight: '700', color: colors.text },
    bubbleTextL: { fontSize: fontSize.lg },
    bubbleTextS: { fontSize: fontSize.sm, fontWeight: '600' },
    bubbleSub: { fontSize: 10, color: colors.textSecondary },

    outlineBtn: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
      paddingVertical: spacing.md, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    },
    outlineBtnText: { fontSize: fontSize.md, fontWeight: '600', color: colors.text },
    primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingVertical: spacing.md, borderRadius: radius.round },
    primaryBtnText: { color: '#fff', fontSize: fontSize.md, fontWeight: '700' },
    rowBtns: { flexDirection: 'row', gap: spacing.sm },

    amountBox: { alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.card },
    amountValue: { fontSize: 40, fontWeight: '700' },
    calcBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2, borderRadius: radius.round },
    calcBtnText: { color: '#fff', fontWeight: '700', fontSize: fontSize.md },

    input: {
      backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, color: colors.text,
      fontSize: fontSize.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
    chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm - 2, borderRadius: radius.round, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.border, maxWidth: '100%' },
    chipText: { fontSize: fontSize.sm, color: colors.text },

    confirmCard: { backgroundColor: colors.card, borderRadius: radius.xl, paddingHorizontal: spacing.md },
    confirmRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
    confirmRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    confirmLabel: { width: 90, fontSize: fontSize.sm, color: colors.textSecondary },
    confirmValue: { flex: 1, fontSize: fontSize.md, color: colors.text, textAlign: 'right' },

    sheetOverlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end', alignItems: 'center' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '80%', width: '100%', maxWidth: 560, paddingBottom: spacing.md },
    sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    sheetTitle: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
    allCatBlock: { gap: spacing.xs },
    allCatRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
    allCatIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    allCatName: { fontSize: fontSize.md, fontWeight: '600', color: colors.text },
  });
}
