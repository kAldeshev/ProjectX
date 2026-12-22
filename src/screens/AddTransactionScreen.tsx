import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Platform, Keyboard, View, TouchableOpacity, TextInput, Modal, ScrollView, FlatList, Image, StyleSheet, ActivityIndicator } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { padBottom } from '../utils/insets';
import { trackAdd } from '../utils/usage';
import { applySubscriptionReminders } from '../utils/reminders';
import { markSubscription, PERIOD_TEXT, SUB_PERIODS, subscriptionKey, subscriptionOf, SubPeriod } from '../utils/subscriptions';
import { useBankStore } from '../store/useBankStore';
import { useSharedStore, operationAuthor } from '../sync/shared';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { DatePicker } from '../components/DatePicker';
import { ParentCategoryList } from '../components/ParentCategoryList';
import { useDictation } from '../hooks/useDictation';
import { aiOptionsFrom, cleanNoteWithAI, findCategoryInText } from '../utils/voiceParser';
import { nextOccurrenceAfter } from '../utils/autoOps';
import { isDebtAccount, knownPeople, personKey } from '../utils/debts';

/** Appends dictated text to an existing note as a new sentence, capitalised. */
function joinNote(base: string, heard: string): string {
  const said = heard.trim();
  if (!said) return base;
  const sentence = said.charAt(0).toUpperCase() + said.slice(1);
  if (!base) return sentence;
  return /[.!?…]$/.test(base) ? `${base} ${sentence}` : `${base}. ${sentence}`;
}
import * as ImagePicker from 'expo-image-picker';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { TransactionType, Account, Category, Transaction, RootStackParamList } from '../types';
import { getExpenseCategories, getIncomeCategories, getCategoryById } from '../data/categories';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { fontSize, spacing, radius, type as T } from '../theme';
import { haptic } from '../utils/haptics';
import { PressableScale } from '../components/ui/PressableScale';
import { sheetWidth } from '../theme/layout';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { format } from 'date-fns';
import { tr, localeTag, dateLocale } from '../i18n';
import { ru } from 'date-fns/locale';

type RouteP = RouteProp<RootStackParamList, 'AddTransaction'>;
type EditRouteP = RouteProp<RootStackParamList, 'EditTransaction'>;

import { userCurrencies, addCurrency, convert, currencySymbol, withSymbol } from '../utils/currency';
import { txAccountName } from '../utils/accountNames';
import { CurrencyPicker } from '../components/CurrencyPicker';

/** Closes the on-screen keyboard and takes the focus off the field it was typing into, so it
 *  does not come back when a sheet (the calculator) closes. */
function dropKeyboard() {
  (TextInput as any).State?.currentlyFocusedInput?.()?.blur?.();
  Keyboard.dismiss();
}

const RECURRING_LABEL: Record<NonNullable<Transaction['recurring']>, string> = {
  none: 'Нет', daily: 'Каждый день', weekly: 'Каждую неделю', monthly: 'Каждый месяц', yearly: 'Каждый год',
};

type SheetType = 'account' | 'toAccount' | 'category' | 'numpad' | 'date' | 'recurring' | 'subscription' | null;

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function AddTransactionScreen() {
  const params = (useRoute<RouteP | EditRouteP>().params ?? {}) as any;
  const tx = useTransactionsStore(s => 'transactionId' in params ? s.transactions.find(t => t.id === params.transactionId) : undefined);
  // A balance correction has no form of its own: it is shown and can be deleted.
  if (tx?.type === 'adjustment') return <AdjustmentView tx={tx} />;
  return <TransactionForm />;
}

/** A balance correction kept out of income and expenses: what it changed, and a way to delete it. */
function AdjustmentView({ tx }: { tx: Transaction }) {
  const colors = useColors();
  const navigation = useNavigation<Nav>();
  const settings = useSettingsStore(s => s.settings);
  const accounts = useAccountsStore(s => s.accounts);
  const styles = useMemo(() => StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
    title: { ...T.title2, color: colors.text, flex: 1 },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, marginHorizontal: spacing.lg, padding: spacing.lg, gap: spacing.sm },
    amount: { fontSize: 28, fontWeight: '700', color: colors.transfer },
    row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
    label: { fontSize: fontSize.md, color: colors.textSecondary },
    value: { fontSize: fontSize.md, color: colors.text, flexShrink: 1, textAlign: 'right' },
    hint: { fontSize: fontSize.sm, color: colors.textSecondary, marginHorizontal: spacing.lg, marginTop: spacing.md, lineHeight: 18 },
    del: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, margin: spacing.lg, padding: spacing.md, borderRadius: radius.round, backgroundColor: colors.card },
    delText: { color: colors.expense, fontWeight: '600', fontSize: fontSize.md },
  }), [colors]);
  const remove = () => Alert.alert(tr('Удалить операцию?'), tr('Остаток счёта вернётся к прежнему.'), [
    { text: tr('Отмена'), style: 'cancel' },
    { text: tr('Удалить'), style: 'destructive', onPress: () => { useTransactionsStore.getState().remove(tx.id); navigation.goBack(); } },
  ]);
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{tr('Корректировка остатка')}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.amount}>{tx.amount > 0 ? '+' : '−'}{formatAmount(Math.abs(tx.amount), withSymbol(settings, tx.currency))}</Text>
        <View style={styles.row}><Text style={styles.label}>{tr('Счёт')}</Text><Text style={styles.value}>{txAccountName(tx, accounts) ?? '?'}</Text></View>
        <View style={styles.row}><Text style={styles.label}>{tr('Дата')}</Text><Text style={styles.value}>{format(new Date(tx.date), 'd MMMM yyyy, HH:mm', { locale: dateLocale() })}</Text></View>
        {tx.note ? <View style={styles.row}><Text style={styles.label}>{tr('Заметка')}</Text><Text style={styles.value}>{tx.note}</Text></View> : null}
      </View>
      <Text style={styles.hint}>{tr('Эта корректировка меняет только остаток счёта и не входит в доходы и расходы.')}</Text>
      <TouchableOpacity style={styles.del} onPress={remove}>
        <MaterialIcons name="delete-outline" size={20} color={colors.expense} />
        <Text style={styles.delText}>{tr('Удалить')}</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

function TransactionForm() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteP | EditRouteP>();
  const params = (route.params ?? {}) as any;

  const isEdit = 'transactionId' in params;
  const existingTx = isEdit
    ? useTransactionsStore.getState().transactions.find(t => t.id === params.transactionId)
    : undefined;

  const addTransaction = useTransactionsStore(s => s.add);
  const updateTransaction = useTransactionsStore(s => s.update);
  const removeTransaction = useTransactionsStore(s => s.remove);
  const toggleFavorite = useTransactionsStore(s => s.toggleFavorite);
  const accounts = useAccountsStore(s => s.accounts);
  const settings = useSettingsStore(s => s.settings);

  const prefill = params.prefill;
  const isCopy = !!prefill?.isCopy;
  // A refund is an expense in the purchase's category that gives the money back.
  const isRefund = !!(existingTx?.isRefund ?? prefill?.isRefund);
  // On a shared account: who added this operation (only when the owner shows it).
  const sharedDocs = useSharedStore(s => s.docs);
  const author = useMemo(() => (existingTx ? operationAuthor(existingTx) : null), [existingTx, sharedDocs]);

  const [type, setType] = useState<TransactionType>(existingTx?.type ?? prefill?.type ?? params.type ?? 'expense');
  const [amount, setAmount] = useState(existingTx ? existingTx.amount.toString() : (prefill?.amount ? prefill.amount.toString() : ''));
  const [categoryId, setCategoryId] = useState(existingTx?.categoryId ?? prefill?.categoryId ?? '');
  const [accountId, setAccountId] = useState(existingTx?.accountId ?? prefill?.accountId ?? params.accountId ?? accounts[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState(existingTx?.toAccountId ?? prefill?.toAccountId ?? '');
  const [note, setNote] = useState(existingTx?.note ?? prefill?.note ?? '');

  // While the user has not picked a category by hand, the note suggests one from what they
  // chose for the same words before. A category picked by hand is never overridden.
  const autoCategoryRef = useRef(false);
  const pickCategory = (id: string) => { autoCategoryRef.current = false; setCategoryId(id); };
  useEffect(() => {
    if (isEdit || type === 'transfer' || type === 'adjustment') return;
    if (categoryId && !autoCategoryRef.current) return;
    const suggested = note.trim() ? findCategoryInText(note, type) : null;
    if (suggested && suggested !== categoryId) {
      autoCategoryRef.current = true;
      setCategoryId(suggested);
    }
  }, [note, type]);

  // Dictating the note: the existing note is either replaced or extended, as the user chooses.
  const noteBaseRef = useRef('');
  const [noteCleaning, setNoteCleaning] = useState(false);
  const noteRef = useRef(note);
  noteRef.current = note;
  const noteDictation = useDictation({
    onPartial: heard => setNote(joinNote(noteBaseRef.current, heard)),
    onFinal: async heard => {
      const base = noteBaseRef.current;
      const raw = joinNote(base, heard);
      setNote(raw);
      const ai = aiOptionsFrom(useSettingsStore.getState().settings);
      if (!ai) return;
      // The AI fixes recognition errors and punctuation in what was just dictated.
      setNoteCleaning(true);
      try {
        const cleaned = await cleanNoteWithAI(heard, ai);
        // Leave the note alone if the user started editing it meanwhile.
        if (noteRef.current === raw) setNote(joinNote(base, cleaned));
      } catch (e: any) {
        Alert.alert(tr('ИИ не смог поправить заметку'), tr('{v0}. Заметка сохранена как распознана.', { v0: e?.message ?? tr('неизвестная ошибка') }));
      } finally {
        setNoteCleaning(false);
      }
    },
    onError: message => Alert.alert(tr('Голосовой ввод'), message),
  });
  const dictateNote = (base: string) => {
    noteBaseRef.current = base;
    noteDictation.start();
  };
  const handleNoteMic = () => {
    if (noteDictation.listening) { noteDictation.stop(); return; }
    if (noteCleaning) return;
    const current = note.trim();
    if (!current) { dictateNote(''); return; }
    Alert.alert(tr('В заметке уже есть текст'), tr('«{v0}»\n\nЧто сделать с надиктованным?', { v0: current.length > 80 ? current.slice(0, 80) + '…' : current }), [
      { text: tr('Дополнить'), onPress: () => dictateNote(current) },
      { text: tr('Перезаписать'), style: 'destructive', onPress: () => dictateNote('') },
      { text: tr('Отмена'), style: 'cancel' },
    ]);
  };
  const [detail, setDetail] = useState(existingTx?.detail ?? '');
  const [photoUri, setPhotoUri] = useState<string | undefined>(existingTx?.photoUri);
  const [date, setDate] = useState(existingTx ? new Date(existingTx.date) : (prefill?.date ? new Date(prefill.date) : new Date()));
  const [tags, setTags] = useState<string[]>(existingTx?.tags ?? []);
  const [recurring, setRecurring] = useState<Transaction['recurring']>(existingTx?.recurring ?? 'none');
  const [person, setPerson] = useState(existingTx?.person ?? prefill?.person ?? '');
  const isAutoCopy = !!existingTx?.autoFrom;
  const [currency, setCurrency] = useState(accounts.find(a => a.id === accountId)?.currency || settings.currency || 'KZT');

  const [activeSheet, setActiveSheet] = useState<SheetType>(null);
  const [numpadValue, setNumpadValue] = useState(existingTx ? existingTx.amount.toString() : (prefill?.amount ? prefill.amount.toString() : ''));
  const [subPeriod, setSubPeriod] = useState<SubPeriod | null>(() => (existingTx && subscriptionOf(existingTx, settings)?.period) || null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  // A new operation is starred when it is saved; an existing one at once, as before.
  const [favoriteNew, setFavoriteNew] = useState(false);
  const isFavorite = isEdit ? !!existingTx?.isFavorite : favoriteNew;
  const [copyAmountTouched, setCopyAmountTouched] = useState(false);
  const [photoMenuVisible, setPhotoMenuVisible] = useState(false);
  const [camPermGranted, setCamPermGranted] = useState(false);
  const [libPermGranted, setLibPermGranted] = useState(false);

  // Task 1: inline category creation state
  const [showCatCreate, setShowCatCreate] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatParentId, setNewCatParentId] = useState('');
  const addCustomCategory = useCategoriesStore(s => s.add);

  const categories = type === 'income' ? getIncomeCategories() : getExpenseCategories();
  const selectedCategory = getCategoryById(categoryId);
  const selectedAccount = accounts.find(a => a.id === accountId);
  const selectedToAccount = accounts.find(a => a.id === toAccountId);
  // An operation on a «Долг» account names who owes or is owed.
  const involvesDebt = isDebtAccount(selectedAccount) || (type === 'transfer' && isDebtAccount(selectedToAccount));
  const allTransactions = useTransactionsStore(s => s.transactions);
  const peopleSuggestions = useMemo(() => {
    if (!involvesDebt) return [];
    const q = personKey(person);
    return knownPeople(allTransactions).filter(p => personKey(p) !== q && (!q || personKey(p).startsWith(q))).slice(0, 6);
  }, [involvesDebt, person, allTransactions]);

  const typeColor = isRefund || type === 'income' ? colors.income : type === 'expense' ? colors.expense : colors.transfer;

  const openSheet = (sheet: SheetType) => { dropKeyboard(); setActiveSheet(sheet); };
  const closeSheet = () => {
    setActiveSheet(null);
    // Android gives the focus back to the last field when a sheet closes; keep the keyboard closed.
    setTimeout(dropKeyboard, 60);
    setTimeout(dropKeyboard, 350);
  };

  // The amount is typed in the account's currency unless another one is picked in the calculator.
  const accountCurrency = (id?: string) => accounts.find(a => a.id === id)?.currency || settings.currency;
  const pickAccount = (id: string, slot: 'account' | 'toAccount') => {
    if (slot === 'toAccount') setToAccountId(id);
    else { setAccountId(id); setCurrency(accountCurrency(id)); }
  };
  // «Новый счёт» from the account sheet: the account created there is picked on return.
  const newAccountFor = useRef<null | { slot: 'account' | 'toAccount'; known: Set<string> }>(null);
  useEffect(() => {
    const pending = newAccountFor.current;
    if (!pending) return;
    const created = accounts.find(a => !pending.known.has(a.id));
    if (created) { newAccountFor.current = null; pickAccount(created.id, pending.slot); }
  }, [accounts]);
  const createAccount = () => {
    newAccountFor.current = { slot: activeSheet === 'toAccount' ? 'toAccount' : 'account', known: new Set(accounts.map(a => a.id)) };
    setActiveSheet(null);
    navigation.navigate('AddAccount' as any);
  };

  const handlePickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    const camPerm = await ImagePicker.requestCameraPermissionsAsync();
    setCamPermGranted(camPerm.granted);
    setLibPermGranted(perm.granted);
    setPhotoMenuVisible(true);
  };

  const pickFromCamera = async () => {
    setPhotoMenuVisible(false);
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 0.8 });
    if (!result.canceled && result.assets[0]) setPhotoUri(result.assets[0].uri);
  };

  const pickFromGallery = async () => {
    setPhotoMenuVisible(false);
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: true, quality: 0.8 });
    if (!result.canceled && result.assets[0]) setPhotoUri(result.assets[0].uri);
  };

  const handleNumpad = useCallback((key: string) => {
    haptic.key();
    setNumpadValue((prev: string) => {
      if (key === 'AC') return '';
      if (key === '⌫') return prev.slice(0, -1);
      if (key === tr('Готово')) {
        const result = safeEvalExpr(prev);
        setAmount(result);
        closeSheet();
        return result;
      }
      return numpadNext(prev, key);
    });
  }, []);

  const handleCreateCategory = () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    const parentCat = newCatParentId ? getCategoryById(newCatParentId) : undefined;
    const catType = parentCat?.type ?? (type === 'transfer' || type === 'adjustment' ? 'expense' : type);
    addCustomCategory({
      name: trimmed,
      type: catType,
      parentId: newCatParentId || undefined,
      icon: 'label',
      color: '#7B6CF6',
      isCustom: true,
      sortOrder: 999,
    });
    // Auto-select the new category (id generated as custom_<timestamp>)
    setTimeout(() => {
      const newCats = type === 'income' ? getIncomeCategories() : getExpenseCategories();
      const created = newCats.find(cat => cat.name === trimmed && cat.isCustom);
      if (created) pickCategory(created.id);
      closeSheet();
    }, 100);
    setNewCatName('');
    setNewCatParentId('');
    setShowCatCreate(false);
  };

  const handleSave = () => {
    const rawValue = numpadValue || amount || '0';
    const typed = parseFloat(safeEvalExpr(rawValue)) || 0;
    if (typed <= 0) {
      openSheet('numpad');
      return;
    }
    // Amounts are kept in the account's currency: one typed in another currency is converted
    // by the rates in Settings, and the typed amount is kept alongside.
    const accCur = accountCurrency(accountId);
    const amtNum = currency && currency !== accCur ? convert(typed, currency, accCur) : typed;
    const toCur = type === 'transfer' && toAccountId ? accountCurrency(toAccountId) : accCur;
    const money = {
      currency: accCur !== settings.currency ? accCur : undefined,
      origAmount: currency && currency !== accCur ? typed : undefined,
      origCurrency: currency && currency !== accCur ? currency : undefined,
      toAmount: toCur !== accCur ? convert(amtNum, accCur, toCur) : undefined,
    };

    // An operation with a repeat period is an auto-operation: copies of it are recorded on
    // the coming dates. A new or changed schedule starts from the first date after today,
    // so nothing is filled in backwards and copies already made stay as they are.
    const auto = recurring && recurring !== 'none';
    const scheduleChanged = !existingTx || existingTx.recurring !== recurring || existingTx.date !== date.toISOString();
    const schedule = auto
      ? {
          isFavorite: true,
          recurringNext: scheduleChanged
            ? nextOccurrenceAfter(date, recurring, new Date(Math.max(date.getTime(), Date.now()))).toISOString()
            : existingTx?.recurringNext,
        }
      : { recurringNext: undefined };
    const personField = involvesDebt && person.trim() ? person.trim() : undefined;

    if (isEdit && existingTx) {
      updateTransaction(existingTx.id, {
        type, amount: amtNum, categoryId, accountId, toAccountId: toAccountId || undefined, ...money,
        note, detail, date: date.toISOString(), tags, recurring, photoUri, person: personField,
        ...(isAutoCopy ? {} : schedule),
      });
      // The mark goes with the words of the note: after a change of the note it moves to the new ones.
      const now: Transaction = { ...existingTx, type, amount: amtNum, categoryId, accountId, note };
      const was = subscriptionOf(existingTx, settings)?.period ?? null;
      if (type === 'expense' && (subPeriod !== was || (subPeriod && subscriptionKey(now) !== subscriptionKey(existingTx)))) {
        markSubscription(subPeriod ? now : existingTx, subPeriod);
        applySubscriptionReminders().catch(() => {});
      }
    } else {
      addTransaction({
        type, amount: amtNum, categoryId, accountId, toAccountId: toAccountId || undefined, ...money,
        note, detail, date: date.toISOString(), tags, recurring, photoUri, createdAt: new Date().toISOString(),
        person: personField,
        ...(isRefund ? { isRefund: true, refundOf: prefill?.refundOf } : {}),
        ...(favoriteNew ? { isFavorite: true } : {}),
        ...schedule,
      });
      if (prefill?.bankDraft) useBankStore.getState().remove([prefill.bankDraft]);
      trackAdd(isRefund ? 'refund' : isCopy ? 'copy' : prefill?.from ?? 'form');
    }

    haptic.success();
    // A copy made from an open operation goes back to the list, not to the operation it copied.
    const routes = navigation.getState().routes;
    if (isCopy && routes[routes.length - 2]?.name === 'EditTransaction') navigation.pop(2);
    else navigation.goBack();
  };

  const handleDelete = () => {
    if (!existingTx) return;
    Alert.alert(tr('Удалить операцию?'), '', [
      { text: tr('Отмена'), style: 'cancel' },
      {
        text: tr('Удалить'), style: 'destructive', onPress: () => {
          removeTransaction(existingTx.id);
          navigation.goBack();
        },
      },
    ]);
  };

  const handleCopy = () => {
    const copyAmount = parseFloat(numpadValue || amount || '0');
    Alert.alert(
      tr('Дата операции'),
      tr('Выберите дату для новой операции'),
      [
        {
          text: tr('Дата оригинала'),
          onPress: () => navigation.navigate('AddTransaction', {
            prefill: { type, amount: copyAmount, categoryId, accountId, toAccountId: toAccountId || undefined, note, person: existingTx?.person, date: existingTx?.date, isCopy: true },
          }),
        },
        {
          text: tr('Текущая дата'),
          onPress: () => navigation.navigate('AddTransaction', {
            prefill: { type, amount: copyAmount, categoryId, accountId, toAccountId: toAccountId || undefined, note, person: existingTx?.person, isCopy: true },
          }),
        },
        { text: tr('Отмена'), style: 'cancel' },
      ],
    );
  };

  // A refund gives the money of an expense back: an income in the «Возврат» category on the
  // same account, dated like the expense, today, or as the user sets in the form.
  const handleRefund = () => {
    if (!existingTx) return;
    // The refund keeps the purchase's category, so it lowers that category's spending
    // rather than showing up as extra income.
    const refund = {
      type: 'expense' as const, amount: existingTx.amount, categoryId: existingTx.categoryId, accountId: existingTx.accountId,
      note: existingTx.note ? tr('Возврат: {note}', { note: existingTx.note }) : tr('Возврат'),
    };
    const create = (when: string) => {
      addTransaction({
        ...refund, detail: '', date: when, tags: [], recurring: 'none',
        createdAt: new Date().toISOString(), isRefund: true, refundOf: existingTx.id,
      });
      trackAdd('refund');
      haptic.success();
      navigation.goBack();
    };
    Alert.alert(tr('Возврат'), tr('Вернуть {amount} {currencySymbol} на тот же счёт. Возврат уменьшит расходы этой категории. Какой датой записать?', { amount: existingTx.amount, currencySymbol: settings.currencySymbol }), [
      { text: tr('Датой операции'), onPress: () => create(existingTx.date) },
      { text: tr('Сегодня'), onPress: () => create(new Date().toISOString()) },
      {
        text: tr('Выбрать дату и сумму'),
        onPress: () => navigation.navigate('AddTransaction', { prefill: { ...refund, isRefund: true, refundOf: existingTx.id } }),
      },
      { text: tr('Отмена'), style: 'cancel' },
    ]);
  };

  const displayAmount = numpadValue || amount || '0';

  const openNumpad = () => {
    dropKeyboard();
    if (isCopy && !copyAmountTouched) {
      setNumpadValue('');
      setCopyAmountTouched(true);
    } else {
      setNumpadValue(amount);
    }
    openSheet('numpad');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        {isRefund ? (
          <View style={[styles.typeTabs, { justifyContent: 'center', alignItems: 'center', paddingVertical: 6 }]}>
            <Text style={[styles.typeTabText, { color: colors.income, fontWeight: '700' }]}>{tr('Возврат')}</Text>
          </View>
        ) : (
        <View style={styles.typeTabs}>
          {(['income', 'expense', 'transfer'] as TransactionType[]).map(t => (
            <TouchableOpacity
              key={t}
              style={[styles.typeTab, type === t && { backgroundColor: t === 'income' ? colors.incomeBg : t === 'expense' ? colors.expenseBg : colors.transferBg }]}
              onPress={() => { setType(t); pickCategory(''); }}
            >
              <Text style={[styles.typeTabText, type === t && { color: t === 'income' ? colors.income : t === 'expense' ? colors.expense : colors.transfer, fontWeight: '700' }]}>
                {t === 'income' ? tr('Доход') : t === 'expense' ? tr('Расход') : tr('Перевод')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        )}
        {settings.favoritesEnabled !== false && (
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => { haptic.selection(); if (isEdit && existingTx) toggleFavorite(existingTx.id); else setFavoriteNew(v => !v); }}
            accessibilityRole="button"
            accessibilityLabel={isFavorite ? tr('Убрать из избранного') : tr('В избранное')}
          >
            <MaterialIcons name={isFavorite ? 'star' : 'star-border'} size={22} color={isFavorite ? '#FFCC02' : colors.textSecondary} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => openSheet('recurring')}
          disabled={isAutoCopy}
          accessibilityRole="button"
          accessibilityLabel={tr('Автоповтор')}
        >
          <MaterialIcons name="repeat" size={22} color={recurring !== 'none' ? colors.primary : colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <KeyboardAwareScrollView bottomOffset={24} style={styles.form} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

        <FieldRow label={tr('Дата')} onPress={() => setShowDatePicker(true)}>
          <Text style={styles.fieldValue}>{format(date, 'dd.MM.yyyy (EEE)', { locale: dateLocale() })}</Text>
          <TouchableOpacity onPress={() => setShowTimePicker(true)} hitSlop={10} style={styles.timeChip} accessibilityRole="button" accessibilityLabel={tr('Изменить время')}>
            <Text style={[styles.fieldValue, { color: colors.primary }]}>{format(date, 'HH:mm')}</Text>
          </TouchableOpacity>
        </FieldRow>

        {type === 'transfer' ? (
          <>
            <FieldRow label={tr('Со счета')} onPress={() => openSheet('account')}>
              {selectedAccount
                ? <Text style={[styles.fieldValue, { color: colors.income }]}>{selectedAccount.name}</Text>
                : <Text style={styles.fieldPlaceholder}>{tr('Выберите счет')}</Text>}
              <MaterialIcons name="swap-vert" size={18} color={colors.textSecondary} />
            </FieldRow>
            <FieldRow label={tr('На счет')} onPress={() => openSheet('toAccount')}>
              {selectedToAccount
                ? <Text style={[styles.fieldValue, { color: colors.expense }]}>{selectedToAccount.name}</Text>
                : <Text style={styles.fieldPlaceholder}>{tr('Выберите счет')}</Text>}
            </FieldRow>
          </>
        ) : (
          <FieldRow label={tr('Счет')} onPress={() => openSheet('account')}>
            {selectedAccount
              ? <Text style={[styles.fieldValue, { color: typeColor }]}>{selectedAccount.name}</Text>
              : <Text style={styles.fieldPlaceholder}>{tr('Выберите счет')}</Text>}
          </FieldRow>
        )}

        {involvesDebt && (
          <View>
            <View style={styles.fieldRow}>
              <MaterialIcons name="person" size={20} color={colors.textSecondary} />
              <Text style={styles.fieldLabel}>{tr('Человек')}</Text>
              <TextInput
                style={styles.detailInput}
                value={person}
                onChangeText={setPerson}
                placeholder={tr('Кто должен или кому должны')}
                placeholderTextColor={colors.textTertiary}
              />
            </View>
            {peopleSuggestions.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ gap: 6, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
                {peopleSuggestions.map(p => (
                  <TouchableOpacity key={p} style={styles.recurringChip} onPress={() => setPerson(p)}>
                    <Text style={styles.recurringChipText}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </View>
        )}

        {type !== 'transfer' && (
          <FieldRow label={tr('Категория')} onPress={() => openSheet('category')}>
            {selectedCategory
              ? <Text style={[styles.fieldValue, { color: typeColor }]}>{selectedCategory.name}</Text>
              : <Text style={styles.fieldPlaceholder}>{tr('Выберите категорию')}</Text>}
          </FieldRow>
        )}

        <FieldRow label={tr('Сумма')} onPress={openNumpad}>
          <Text style={[styles.fieldValue, displayAmount !== '0' ? { color: typeColor, fontWeight: '700' } : {}]}>
            {displayAmount !== '0' ? `${displayAmount} ${currencySymbol(currency)}` : ''}
          </Text>
        </FieldRow>

        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>{tr('Заметки')}</Text>
          <TextInput
            style={styles.noteInput}
            value={note}
            onChangeText={setNote}
            placeholder={noteDictation.listening ? tr('Говорите…') : tr('Введите заметку')}
            placeholderTextColor={colors.textTertiary}
            multiline
            editable={!noteCleaning}
          />
          {noteCleaning && (
            <View style={styles.noteCleaning}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.noteCleaningText}>{tr('ИИ')}</Text>
            </View>
          )}
          {noteDictation.supported && !noteCleaning && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Голосовой ввод')}
              style={[styles.noteMicBtn, noteDictation.listening && { backgroundColor: colors.primary }]}
              onPress={handleNoteMic}
              hitSlop={8}
            >
              <MaterialIcons
                name={noteDictation.listening ? 'mic' : 'mic-none'}
                size={20}
                color={noteDictation.listening ? colors.white : colors.primary}
              />
            </TouchableOpacity>
          )}
        </View>

        {isAutoCopy ? (
          <View style={styles.fieldRow}>
            <MaterialIcons name="autorenew" size={20} color={colors.textSecondary} />
            <Text style={[styles.fieldLabel, { flex: 1 }]}>{tr('Создано авто-операцией')}</Text>
            <TouchableOpacity onPress={() => existingTx?.autoFrom && navigation.replace('EditTransaction', { transactionId: existingTx.autoFrom })}>
              <Text style={styles.feesBtnText}>{tr('Открыть шаблон')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
        recurring !== 'none' ? (
          <TouchableOpacity style={styles.fieldRow} onPress={() => openSheet('recurring')}>
            <MaterialIcons name="autorenew" size={20} color={colors.primary} />
            <Text style={[styles.fieldLabel, { flex: 1 }]}>{tr('Автоповтор')}</Text>
            <Text style={[styles.fieldValue, { color: colors.primary }]}>{tr(RECURRING_LABEL[recurring ?? 'none'])}</Text>
          </TouchableOpacity>
        ) : null
        )}
        {!isAutoCopy && recurring !== 'none' && (
          <Text style={styles.autoHint}>
            {tr('Операция попадёт в избранное и будет записываться сама')}
            {existingTx?.recurringNext && existingTx.recurring === recurring
              ? tr('. Следующая — {v0}.', { v0: new Date(existingTx.recurringNext).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long' }) })
              : tr(' начиная со следующей даты после сегодняшней.')}
            {' '}{tr('Изменения применятся только к будущим записям.')}
          </Text>
        )}

        {isEdit && type === 'expense' && !existingTx?.isRefund && (
          <TouchableOpacity style={styles.fieldRow} onPress={() => openSheet('subscription')} accessibilityRole="button">
            <Text style={[styles.fieldLabel, { flex: 1 }]}>{tr('Это подписка')}</Text>
            <Text style={[styles.fieldValue, { color: subPeriod ? colors.primary : colors.textSecondary }]}>{subPeriod ? tr(PERIOD_TEXT[subPeriod]) : tr('Отметить')}</Text>
          </TouchableOpacity>
        )}

        <View style={styles.fieldRow}>
          <Text style={styles.fieldLabel}>{tr('Детали')}</Text>
          <TextInput
            style={styles.detailInput}
            value={detail}
            onChangeText={setDetail}
            placeholder={tr('Добавить детали')}
            placeholderTextColor={colors.textTertiary}
            multiline
          />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Фото')} hitSlop={8} style={styles.cameraBtn} onPress={handlePickPhoto}>
            <MaterialIcons name={photoUri ? 'photo' : 'camera-alt'} size={22} color={photoUri ? typeColor : colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {photoUri ? (
          <View style={styles.photoPreview}>
            <Image source={{ uri: photoUri }} style={styles.photoThumb} />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Удалить')} hitSlop={8} style={styles.photoRemoveBtn} onPress={() => setPhotoUri(undefined)}>
              <MaterialIcons name="close" size={16} color={colors.white} />
            </TouchableOpacity>
          </View>
        ) : null}

        {author ? (
          <View style={styles.fieldRow}>
            <MaterialIcons name="person-outline" size={20} color={colors.textSecondary} />
            <Text style={[styles.fieldLabel, { flex: 1 }]}>{tr('Добавил(а)')}</Text>
            <Text style={styles.fieldValue} numberOfLines={1}>{author}</Text>
          </View>
        ) : null}

        <View style={{ height: 24 }} />
      </KeyboardAwareScrollView>

      {isEdit && (
        <View style={styles.actionBtns}>
          <TouchableOpacity style={styles.actionBtn} onPress={handleDelete}>
            <MaterialIcons name="delete-outline" size={20} color={colors.expense} />
            <Text style={[styles.actionBtnText, { color: colors.expense }]}>{tr('Удалить')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn} onPress={handleCopy}>
            <MaterialIcons name="content-copy" size={20} color={colors.text} />
            <Text style={styles.actionBtnText}>{tr('Копия')}</Text>
          </TouchableOpacity>
          {existingTx?.type === 'expense' && !existingTx.isRefund && (
            <TouchableOpacity style={styles.actionBtn} onPress={handleRefund}>
              <MaterialIcons name="undo" size={20} color={colors.income} />
              <Text style={[styles.actionBtnText, { color: colors.income }]}>{tr('Возврат')}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <View style={styles.bottomBtns}>
        <PressableScale style={[styles.saveBtn, { backgroundColor: typeColor }]} onPress={handleSave} scaleTo={0.97} accessibilityRole="button">
          <Text style={styles.saveBtnText}>{tr('Сохранить')}</Text>
        </PressableScale>
      </View>

      {showDatePicker && (
        <DatePicker value={date} onClose={d => { setShowDatePicker(false); if (d) setDate(d); }} />
      )}
      {showTimePicker && (
        <DatePicker mode="time" value={date} onClose={d => { setShowTimePicker(false); if (d) setDate(d); }} />
      )}

      <BottomSheet visible={activeSheet === 'account' || activeSheet === 'toAccount'} onClose={closeSheet} title={tr('Счёт')}
        action={
          <TouchableOpacity onPress={createAccount} hitSlop={10} accessibilityLabel={tr('Новый счёт')}>
            <MaterialIcons name="edit" size={21} color={colors.textSecondary} />
          </TouchableOpacity>
        }>
        <AccountGrid
          accounts={accounts}
          selectedId={activeSheet === 'toAccount' ? toAccountId : accountId}
          onSelect={(id) => { pickAccount(id, activeSheet === 'toAccount' ? 'toAccount' : 'account'); closeSheet(); }}
        />
      </BottomSheet>

      <BottomSheet visible={activeSheet === 'recurring'} onClose={closeSheet} title={tr('Автоповтор')}>
        {(['none', 'daily', 'weekly', 'monthly', 'yearly'] as const).map(r => (
          <TouchableOpacity
            key={r}
            style={styles.recurringRow}
            onPress={() => { haptic.selection(); setRecurring(r); closeSheet(); }}
            accessibilityRole="radio"
            accessibilityState={{ selected: recurring === r }}
          >
            <Text style={[styles.recurringRowText, recurring === r && { color: colors.primary, fontWeight: '600' }]}>{tr(RECURRING_LABEL[r])}</Text>
            {recurring === r && <MaterialIcons name="check" size={22} color={colors.primary} />}
          </TouchableOpacity>
        ))}
        <Text style={[styles.autoHint, { marginBottom: spacing.lg }]}>
          {tr('Операция с автоповтором попадёт в избранное и будет записываться сама в следующие даты.')}
        </Text>
      </BottomSheet>

      <BottomSheet visible={activeSheet === 'subscription'} onClose={closeSheet} title={tr('Это подписка')}>
        {([null, ...SUB_PERIODS] as const).map(p => (
          <TouchableOpacity
            key={p ?? 'none'}
            style={styles.recurringRow}
            onPress={() => { haptic.selection(); setSubPeriod(p); closeSheet(); }}
            accessibilityRole="radio"
            accessibilityState={{ selected: subPeriod === p }}
          >
            <Text style={[styles.recurringRowText, subPeriod === p && { color: colors.primary, fontWeight: '600' }]}>{p ? tr(PERIOD_TEXT[p]) : tr('Не подписка')}</Text>
            {subPeriod === p && <MaterialIcons name="check" size={22} color={colors.primary} />}
          </TouchableOpacity>
        ))}
        <Text style={[styles.autoHint, { marginBottom: spacing.lg }]}>
          {tr('Все расходы с такой же заметкой будут считаться этой подпиской. Сами операции не создаются.')}
        </Text>
      </BottomSheet>

      <BottomSheet visible={activeSheet === 'category'} onClose={closeSheet} title={tr('Категория')}>
        <TouchableOpacity
          style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}
          onPress={() => setShowCatCreate(true)}
        >
          <MaterialIcons name="add-circle-outline" size={18} color={colors.primary} />
          <Text style={{ fontSize: fontSize.sm, color: colors.primary, marginLeft: spacing.sm, fontWeight: '600' }}>{tr('Новая категория / подкатегория')}</Text>
        </TouchableOpacity>
        <CategoryList categories={categories} selectedId={categoryId} onSelect={(id) => { pickCategory(id); closeSheet(); }} />
      </BottomSheet>

      <Modal visible={showCatCreate} transparent animationType="fade" onRequestClose={() => setShowCatCreate(false)}>
        {/* At the top of the screen, with the buttons first: the keyboard opens below and never covers them. */}
        <View style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-start', alignItems: 'center', padding: spacing.lg, paddingTop: spacing.xxl }}>
          <View style={{ backgroundColor: colors.card, borderRadius: radius.xl, padding: spacing.lg, width: '100%', maxWidth: 480, gap: spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <TouchableOpacity style={{ paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border }} onPress={() => setShowCatCreate(false)}>
                <Text style={{ color: colors.textSecondary, fontSize: fontSize.md }}>{tr('Отмена')}</Text>
              </TouchableOpacity>
              <Text style={{ flex: 1, textAlign: 'center', fontSize: fontSize.lg, fontWeight: '700', color: colors.text }} numberOfLines={1}>{tr('Новая категория')}</Text>
              <TouchableOpacity style={{ paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.round, backgroundColor: newCatName.trim() ? colors.primary : colors.cardAlt }} onPress={handleCreateCategory} disabled={!newCatName.trim()}>
                <Text style={{ color: newCatName.trim() ? colors.white : colors.textTertiary, fontSize: fontSize.md, fontWeight: '700' }}>{tr('Создать')}</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              style={{ backgroundColor: colors.surface, color: colors.text, fontSize: fontSize.md, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}
              placeholder={tr('Название')}
              placeholderTextColor={colors.textTertiary}
              value={newCatName}
              onChangeText={setNewCatName}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => { if (newCatName.trim()) handleCreateCategory(); }}
            />
            <Text style={{ fontSize: fontSize.sm, color: colors.textSecondary }}>{tr('Родительская категория (если подкатегория)')}</Text>
            <ParentCategoryList
              parents={categories.filter(c => !c.parentId)}
              value={newCatParentId}
              onChange={id => setNewCatParentId(id ?? '')}
              maxHeight={260}
            />
          </View>
        </View>
      </Modal>

      <BottomSheet visible={activeSheet === 'numpad'} onClose={() => { setAmount(numpadValue); closeSheet(); }} title="">
        <NumpadPanel value={numpadValue} onKey={handleNumpad} currency={currency} onCurrencyChange={setCurrency} typeColor={typeColor} />
      </BottomSheet>

      <Modal visible={photoMenuVisible} transparent animationType="fade" onRequestClose={() => setPhotoMenuVisible(false)}>
        <TouchableOpacity style={styles.photoOverlay} onPress={() => setPhotoMenuVisible(false)} activeOpacity={1}>
          <View style={styles.photoMenu}>
            <Text style={styles.photoMenuTitle}>{tr('Фото')}</Text>
            {camPermGranted && (
              <TouchableOpacity style={styles.photoMenuItem} onPress={pickFromCamera}>
                <MaterialIcons name="camera-alt" size={22} color={colors.text} />
                <Text style={styles.photoMenuItemText}>{tr('Камера')}</Text>
              </TouchableOpacity>
            )}
            {libPermGranted && (
              <TouchableOpacity style={styles.photoMenuItem} onPress={pickFromGallery}>
                <MaterialIcons name="photo-library" size={22} color={colors.text} />
                <Text style={styles.photoMenuItemText}>{tr('Галерея')}</Text>
              </TouchableOpacity>
            )}
            {photoUri && (
              <TouchableOpacity style={styles.photoMenuItem} onPress={() => { setPhotoMenuVisible(false); setPhotoUri(undefined); }}>
                <MaterialIcons name="delete" size={22} color={colors.expense} />
                <Text style={[styles.photoMenuItemText, { color: colors.expense }]}>{tr('Удалить фото')}</Text>
              </TouchableOpacity>
            )}
            <View style={styles.photoMenuSep} />
            <TouchableOpacity style={styles.photoMenuItem} onPress={() => setPhotoMenuVisible(false)}>
              <Text style={[styles.photoMenuItemText, { textAlign: 'center', width: '100%', color: colors.textSecondary }]}>{tr('Отмена')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

function FieldRow({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.fieldRow} onPress={onPress} activeOpacity={0.7}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.fieldRight}>{children}</View>
    </TouchableOpacity>
  );
}

function BottomSheet({ visible, onClose, title, children, action }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.sheetOverlay} onPress={onClose} activeOpacity={1}>
        <View style={[styles.sheetContainer, padBottom(styles.sheetContainer, insets.bottom)]} onStartShouldSetResponder={() => true}>
          <View style={styles.grabber} />
          {title ? (
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{title}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
                {action}
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Закрыть')} hitSlop={8} onPress={onClose}><MaterialIcons name="close" size={22} color={colors.textSecondary} /></TouchableOpacity>
              </View>
            </View>
          ) : null}
          {children}
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

function AccountGrid({ accounts, selectedId, onSelect }: { accounts: Account[]; selectedId: string; onSelect: (id: string) => void }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <FlatList
      data={accounts}
      numColumns={3}
      keyExtractor={item => item.id}
      contentContainerStyle={{ padding: spacing.md }}
      renderItem={({ item }) => (
        <TouchableOpacity style={[styles.acctCell, item.id === selectedId && styles.acctCellSelected]} onPress={() => onSelect(item.id)}>
          <Text style={[styles.acctCellText, item.id === selectedId && { color: colors.primary }]} numberOfLines={2} textBreakStrategy="simple">{item.name}</Text>
        </TouchableOpacity>
      )}
    />
  );
}

function CategoryList({ categories, selectedId, onSelect }: { categories: Category[]; selectedId: string; onSelect: (id: string) => void }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const parents = categories.filter(c => !c.parentId || !categories.find(p => p.id === c.parentId));
  const childrenMap = new Map<string, Category[]>();
  for (const cat of categories) {
    if (cat.parentId) {
      const existing = childrenMap.get(cat.parentId) ?? [];
      childrenMap.set(cat.parentId, [...existing, cat]);
    }
  }
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }}>
      {parents.map(cat => {
        const children = childrenMap.get(cat.id) ?? [];
        return (
          <React.Fragment key={cat.id}>
            <TouchableOpacity style={[styles.catRow, cat.id === selectedId && styles.catRowSelected]} onPress={() => onSelect(cat.id)}>
              <View style={[styles.catDot, { backgroundColor: cat.color }]} />
              <Text style={[styles.catName, cat.id === selectedId && { color: colors.primary }]}>{cat.name}</Text>
              {children.length > 0 && <MaterialIcons name="expand-more" size={18} color={colors.textTertiary} />}
            </TouchableOpacity>
            {children.map(sub => (
              <TouchableOpacity key={sub.id} style={[styles.catRow, styles.catSubRow, sub.id === selectedId && styles.catRowSelected]} onPress={() => onSelect(sub.id)}>
                <View style={{ width: 16 }} />
                <View style={[styles.catDot, { backgroundColor: sub.color || cat.color, width: 8, height: 8, borderRadius: 4 }]} />
                <Text style={[styles.catName, styles.catSubName, sub.id === selectedId && { color: colors.primary }]}>{sub.name}</Text>
              </TouchableOpacity>
            ))}
          </React.Fragment>
        );
      })}
    </ScrollView>
  );
}

/** The calculator's expression after pressing a key (everything except «Готово»). */
export function numpadNext(prev: string, key: string): string {
  if (key === 'AC') return '';
  if (key === '⌫') return prev.slice(0, -1);
  if (key === '=') return safeEvalExpr(prev);
  if (['+', '-', '*', '/'].includes(key)) {
    if (!prev) return prev;
    if (/[+\-*/]$/.test(prev)) return prev.slice(0, -1) + key;
    return prev + key;
  }
  if (key === '.') {
    const lastNum = prev.split(/[+\-*/]/).pop() ?? '';
    if (lastNum.includes('.')) return prev;
    return (prev || '0') + '.';
  }
  const lastNum = prev.split(/[+\-*/]/).pop() ?? '';
  const beforeLast = prev.slice(0, prev.length - lastNum.length);
  if (lastNum === '0') return beforeLast + key;
  if (lastNum.includes('.') && lastNum.split('.')[1].length >= 2) return prev;
  if (prev.length >= 15) return prev;
  return prev + key;
}

export function safeEvalExpr(expr: string): string {
  if (!expr) return '0';
  const sanitized = expr.replace(/,/g, '.');
  if (!/^[\d+\-*/.]+$/.test(sanitized)) return expr;
  try {
    // eslint-disable-next-line no-new-func
    const result = new Function('return (' + sanitized + ')')();
    if (typeof result !== 'number' || !isFinite(result)) return '0';
    return Number.isInteger(result) ? result.toString() : parseFloat(result.toFixed(2)).toString();
  } catch {
    return expr;
  }
}

export function NumpadPanel({ value, onKey, currency, onCurrencyChange, typeColor }: {
  value: string; onKey: (k: string) => void; currency: string;
  onCurrencyChange: (c: string) => void; typeColor: string;
}) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [pickCurrency, setPickCurrency] = useState(false);
  const currencyList = [...new Set([...userCurrencies(), currency])];

  // On a computer the amount can be typed on the keyboard as well.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const map: Record<string, string> = {
      Backspace: '⌫', Delete: 'AC', Enter: tr('Готово'), NumpadEnter: tr('Готово'), '=': '=',
      ',': '.', '.': '.', '+': '+', '-': '-', '*': '*', '/': '/',
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const key = /^[0-9]$/.test(e.key) ? e.key : map[e.key];
      if (!key) return;
      e.preventDefault();
      // Caught before the focused element sees it: Enter must not also press a button behind the calculator.
      e.stopPropagation();
      onKey(key);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onKey]);

  const keys = [
    ['AC', '⌫', '/', '*'],
    ['7', '8', '9', '-'],
    ['4', '5', '6', '+'],
    ['1', '2', '3', '='],
    ['00', '0', '.', tr('Готово')],
  ];
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.currencyScroll}>
        {currencyList.map(code => (
          <TouchableOpacity key={code} style={[styles.currencyTab, code === currency && { borderBottomColor: typeColor, borderBottomWidth: 2 }]} onPress={() => onCurrencyChange(code)}>
            <Text style={[styles.currencyTabText, code === currency && { color: typeColor, fontWeight: '700' }]}>{currencySymbol(code)} {code}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={styles.currencyTab} onPress={() => setPickCurrency(true)} accessibilityLabel={tr('Добавить валюту')}>
          <MaterialIcons name="add" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      </ScrollView>
      <CurrencyPicker visible={pickCurrency} title={tr('Добавить валюту')} selected={currency}
        onPick={code => { addCurrency(code); onCurrencyChange(code); }} onClose={() => setPickCurrency(false)} />
      <View style={styles.numpadDisplay}>
        <Text style={[styles.numpadAmount, { color: typeColor }]} adjustsFontSizeToFit numberOfLines={1}>{value || '0'}</Text>
      </View>
      <View style={styles.numpadGrid}>
        {keys.map((row, ri) => (
          <View key={ri} style={styles.numpadRow}>
            {row.map(key => (
              <TouchableOpacity
                key={key}
                style={[
                  styles.numpadKey,
                  key === tr('Готово') && [styles.numpadKeyDone, { backgroundColor: typeColor }],
                  key === '⌫' && styles.numpadKeyDel,
                  key === 'AC' && styles.numpadKeyAC,
                  (key === '+' || key === '-' || key === '*' || key === '/') && styles.numpadKeyPlus,
                  key === '=' && styles.numpadKeyEqual,
                ]}
                onPress={() => onKey(key)}
              >
                <Text style={[
                  styles.numpadKeyText,
                  key === tr('Готово') && styles.numpadKeyDoneText,
                  key === 'AC' && styles.numpadKeyACText,
                  (key === '+' || key === '-' || key === '*' || key === '/') && styles.numpadKeyPlusText,
                  key === '=' && styles.numpadKeyEqualText,
                ]}>{key}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  headerBtn: { padding: spacing.sm },
  timeChip: { marginLeft: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.sm, backgroundColor: colors.primaryBg },
  recurringRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  recurringRowText: { fontSize: fontSize.md, color: colors.text },
  typeTabs: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 2, padding: 2, borderRadius: 9, backgroundColor: colors.fill, marginHorizontal: spacing.sm },
  typeTab: { flex: 1, maxWidth: 110, paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: 7, alignItems: 'center' },
  typeTabText: { ...T.footnote, fontWeight: '500', color: colors.textSecondary },
  form: { flex: 1 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  fieldLabel: { width: 90, ...T.subhead, color: colors.textSecondary },
  fieldRight: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm },
  fieldValue: { ...T.body, color: colors.text },
  fieldPlaceholder: { ...T.body, color: colors.textTertiary },
  noteInput: { flex: 1, fontSize: fontSize.md, color: colors.text, minHeight: 36, textAlignVertical: 'top' },
  noteCleaning: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  noteCleaningText: { fontSize: fontSize.xs, color: colors.primary, fontWeight: '700' },
  noteMicBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary + '22' },
  detailInput: { flex: 1, fontSize: fontSize.md, color: colors.text, minHeight: 36, textAlignVertical: 'top' },
  cameraBtn: { padding: spacing.sm },
  photoOverlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center' },
  photoMenu: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.md, minWidth: 250 },
  photoMenuTitle: { fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: spacing.sm, textAlign: 'center' },
  photoMenuItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.sm },
  photoMenuItemText: { fontSize: fontSize.md, color: colors.text },
  photoMenuSep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.xs },
  photoPreview: { marginHorizontal: spacing.lg, marginBottom: spacing.sm, position: 'relative', alignSelf: 'flex-start' },
  photoThumb: { width: 80, height: 80, borderRadius: radius.md },
  photoRemoveBtn: { position: 'absolute', top: -6, right: -6, backgroundColor: colors.expense, borderRadius: 10, width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  feesBtn: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  feesBtnText: { fontSize: fontSize.xs, color: colors.textSecondary },
  autoHint: { fontSize: fontSize.xs, color: colors.textSecondary, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, marginTop: -4 },
  recurringChip: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  recurringChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  recurringChipText: { fontSize: fontSize.xs, color: colors.textSecondary },
  recurringChipTextActive: { color: colors.white, fontWeight: '700' },
  actionBtns: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingVertical: spacing.md },
  actionBtnText: { ...T.subhead, color: colors.text },
  bottomBtns: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  saveBtn: { flex: 1, minHeight: 50, justifyContent: 'center', borderRadius: radius.lg + 2, alignItems: 'center' },
  saveBtnText: { ...T.headline, color: colors.white },
  sheetOverlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.borderLight, marginTop: 6 },
  sheetContainer: { ...sheetWidth, backgroundColor: colors.surface, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, maxHeight: '80%' },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm + 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  sheetTitle: { ...T.headline, color: colors.text },
  acctCell: { flex: 1, margin: 3, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center', minHeight: 60 },
  acctCellSelected: { borderWidth: 2, borderColor: colors.primary },
  acctCellText: { fontSize: fontSize.sm, color: colors.text, textAlign: 'center' },
  catRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  catSubRow: { paddingLeft: spacing.lg + 16 },
  catRowSelected: { backgroundColor: colors.cardAlt },
  catDot: { width: 12, height: 12, borderRadius: 6, marginRight: spacing.md },
  catName: { flex: 1, ...T.body, color: colors.text },
  catSubName: { fontSize: fontSize.sm, color: colors.textSecondary },
  currencyScroll: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  currencyTab: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  currencyTabText: { fontSize: fontSize.md, color: colors.textSecondary },
  numpadDisplay: { paddingHorizontal: spacing.xl, paddingVertical: spacing.sm, alignItems: 'flex-end' },
  numpadAmount: { fontSize: 40, lineHeight: 48, fontWeight: '300', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  numpadGrid: { paddingHorizontal: spacing.xs },
  numpadRow: { flexDirection: 'row' },
  numpadKey: { flex: 1, paddingVertical: 16, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, margin: 3, backgroundColor: colors.cardAlt },
  numpadKeyText: { fontSize: 24, color: colors.text, fontWeight: '400', fontVariant: ['tabular-nums'] },
  numpadKeyDel: { backgroundColor: colors.surface },
  numpadKeyPlus: { backgroundColor: colors.primaryBg },
  numpadKeyPlusText: { color: colors.primary, fontWeight: '700', fontSize: fontSize.xl },
  numpadKeyAC: { backgroundColor: colors.expense },
  numpadKeyACText: { color: colors.white, fontWeight: '700', fontSize: fontSize.xl },
  numpadKeyEqual: { backgroundColor: colors.incomeBg },
  numpadKeyEqualText: { color: colors.income, fontWeight: '700', fontSize: fontSize.xl },
  numpadKeyDone: { flex: 1 },
  numpadKeyDoneText: { fontSize: fontSize.md, color: colors.white, fontWeight: '700' },
});
}
