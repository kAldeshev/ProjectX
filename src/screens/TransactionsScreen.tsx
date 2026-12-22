import React, { useState, useMemo, useCallback, useEffect, useRef, useContext } from 'react';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { View, SectionList, TouchableOpacity, ScrollView, StyleSheet, TextInput, Modal, BackHandler, PanResponder, GestureResponderEvent, PanResponderGestureState } from 'react-native';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { padBottom } from '../utils/insets';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, Transaction } from '../types';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { monthlyLimit } from '../utils/planning';
import { useAccountsStore } from '../store/useAccountsStore';
import { TransactionItem } from '../components/TransactionItem';
import { CalendarView } from '../components/CalendarView';
import { getCategoryById, isIncomeCategory } from '../data/categories';
import { knownPeople, effectOn, isDebtAccount, debtsByPerson, personKey, personOperations } from '../utils/debts';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { fontSize, spacing, radius, type as T, shadow } from '../theme';
import { PressableScale } from '../components/ui/PressableScale';
import { haptic } from '../utils/haptics';
import { sheetWidth } from '../theme/layout';
import { formatAmount } from '../utils/formatters';
import { withSymbol } from '../utils/currency';
import { budgetLimit } from '../utils/budgetPlan';
import { VoiceInputModal } from '../components/VoiceInputModal';
import { useBankStore } from '../store/useBankStore';
import { MonthYearPicker } from '../components/MonthYearPicker';
import { MonthPlanBar } from '../components/MonthPlanBar';
import { useQuickAction } from '../utils/quickActions';
import { periodLabel } from '../utils/autoOps';
import { useTourTarget } from '../components/Tour';
import {
  formatMonthYear,
  formatMonthYearShort,
  formatWeekday,
  formatDayNum,
  groupByDate,
  addMonths,
  subMonths,
  parseISO,
  isSameMonth,
  isSameDay,
} from '../utils/dateUtils';
import { startOfMonth, endOfMonth, format } from 'date-fns';
import { ru } from 'date-fns/locale';
import { tr, localeTag, dateLocale } from '../i18n';
import { signedAmount } from '../utils/amounts';
import { txAccountName } from '../utils/accountNames';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type SubTab = 'day' | 'calendar' | 'month' | 'summary';

const SUB_TABS: { key: SubTab; label: string }[] = [
  { key: 'day', label: 'День' },
  { key: 'calendar', label: 'Календарь' },
  { key: 'month', label: 'Месяц' },
  { key: 'summary', label: 'Итог' },
];

/**
 * The Операции tab. Opened from the Assets tab with an `accountId`, the same screen shows only
 * the operations of that account, with a back arrow and a pencil that opens the account itself.
 * With a `person` (Счета → Долги по людям) it shows that person's debt operations the same way.
 */
export function TransactionsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  // Inside the tabs the tab bar sits under the screen; an account's page has no tab bar.
  const inTabs = useContext(BottomTabBarHeightContext) !== undefined;
  // The add buttons are placed absolutely, so the screen's bottom padding does not move them.
  const fabLift = inTabs ? null : { bottom: spacing.lg + insets.bottom };
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const params = useRoute().params as { accountId?: string; person?: string } | undefined;
  const accountId = params?.accountId;
  // '' is the «Без имени» row of the debts.
  const person = params?.person;
  const personMode = person !== undefined;
  const account = useAccountsStore(s => accountId ? s.accounts.find(a => a.id === accountId) : undefined);
  const allAccounts = useAccountsStore(s => s.accounts);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [monthPicker, setMonthPicker] = useState(false);
  const [activeTab, setActiveTab] = useState<SubTab>('day');
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [voiceVisible, setVoiceVisible] = useState(false);
  const [searchMode, setSearchMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense' | 'transfer'>('all');
  const [filterModal, setFilterModal] = useState(false);
  const [favModal, setFavModal] = useState(false);
  // «Одной кнопкой»: the add methods open from the big button.
  const [fabOpen, setFabOpen] = useState(false);
  const searchRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  // The tutorial highlights these on the main Операции tab (not on an account's page).
  const onTab = !accountId && !personMode;
  const tourMonth = useTourTarget('tx-month', onTab);
  const tourTools = useTourTarget('tx-tools', onTab);
  const tourSubtabs = useTourTarget('tx-subtabs', onTab);
  const tourSummary = useTourTarget('tx-summary', onTab);
  const tourAdd = useTourTarget('fab-add', onTab);
  const tourMic = useTourTarget('fab-mic', onTab);
  const tourStep = useTourTarget('fab-step', onTab);

  const allTransactions = useTransactionsStore(s => s.transactions);
  const transactions = useMemo(
    () => personMode ? personOperations(allTransactions, allAccounts, person!)
      : accountId ? allTransactions.filter(t => t.accountId === accountId || t.toAccountId === accountId) : allTransactions,
    [allTransactions, allAccounts, accountId, personMode, person],
  );
  // A person's debt: positive, they owe the user; negative, the user owes them.
  const personDebt = useMemo(
    () => personMode ? debtsByPerson(allTransactions, allAccounts).find(d => personKey(d.person) === personKey(person!)) : undefined,
    [personMode, person, allTransactions, allAccounts],
  );

  // Long press on an operation starts choosing several of them, to delete them at once.
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const choosing = chosen !== null;
  const toggleChosen = (id: string) => setChosen(prev => {
    const next = new Set(prev ?? []);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next.size ? next : null;
  });
  const itemProps = (t: Transaction) => ({
    onPress: () => (choosing ? toggleChosen(t.id) : navigation.navigate('EditTransaction', { transactionId: t.id })),
    onLongPress: () => { haptic.selection(); toggleChosen(t.id); },
    selected: choosing ? chosen!.has(t.id) : undefined,
  });
  const deleteChosen = () => {
    if (!chosen) return;
    const ids = [...chosen];
    Alert.alert(tr('Удалить операции ({count})?', { count: ids.length }), tr('Остатки счетов вернутся к прежним.'), [
      { text: tr('Отмена'), style: 'cancel' },
      { text: tr('Удалить'), style: 'destructive', onPress: () => { useTransactionsStore.getState().bulkRemove(ids); setChosen(null); } },
    ]);
  };
  useEffect(() => {
    if (!choosing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setChosen(null); return true; });
    return () => sub.remove();
  }, [choosing]);
  // Another month, tab or the search shows other operations: the choice is dropped.
  useEffect(() => { setChosen(null); }, [activeTab, currentDate, searchMode]);
  const settings = useSettingsStore(s => s.settings);
  const formOn = settings.formInputEnabled !== false;
  const stepOn = settings.stepInputEnabled !== false;
  const micOn = settings.voiceInputEnabled !== false;
  const lineOn = settings.lineInputEnabled !== false;
  const receiptOn = settings.receiptInputEnabled !== false;
  const [lineVisible, setLineVisible] = useState(false);
  const draftCount = useBankStore(s => s.drafts.length);
  // A home-screen widget asked for the voice or one-line input.
  const quickPending = useQuickAction(s => s.pending);
  useEffect(() => {
    if (!quickPending || accountId || personMode) return;
    if (quickPending === 'voice') setVoiceVisible(true); else if (quickPending === 'fav') setFavModal(true); else setLineVisible(true);
    useQuickAction.setState({ pending: null, sheet: true });
  }, [quickPending, accountId, personMode]);
  // A widget's input is over when its sheet closes (see quickActions.ts).
  const sheetOpen = voiceVisible || lineVisible || favModal;
  useEffect(() => { if (onTab) useQuickAction.setState({ sheet: sheetOpen }); }, [sheetOpen, onTab]);

  const favorites = useMemo(() => transactions.filter(t => t.isFavorite), [transactions]);

  const monthTransactions = useMemo(
    () => transactions.filter(t => isSameMonth(parseISO(t.date), currentDate))
      .sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, currentDate],
  );

  // Search across ALL transactions (not just current month)
  const searchResults = useMemo(() => {
    if (!searchMode || searchQuery.trim().length < 1) return [];
    const q = searchQuery.trim().toLowerCase();
    return transactions
      .filter(t => {
        if (filterType !== 'all' && t.type !== filterType) return false;
        const cat = getCategoryById(t.categoryId);
        // A transfer matches by either of its two accounts.
        const accountNames = [txAccountName(t, allAccounts), txAccountName(t, allAccounts, true)]
          .map(n => n?.toLowerCase());
        return (
          cat?.name.toLowerCase().includes(q) ||
          t.note?.toLowerCase().includes(q) ||
          t.detail?.toLowerCase().includes(q) ||
          // Whom money was lent to or borrowed from.
          t.person?.toLowerCase().includes(q) ||
          accountNames.some(n => n && n.includes(q)) ||
          String(t.amount).includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [searchMode, searchQuery, transactions, filterType, allAccounts]);
  const people = useMemo(() => (searchMode ? knownPeople(transactions).slice(0, 12) : []), [searchMode, transactions]);

  const openSearch = () => {
    setSearchMode(true);
    setTimeout(() => searchRef.current?.focus(), 150);
  };
  const closeSearch = () => { setSearchMode(false); setSearchQuery(''); };

  const summary = useMemo(() => {
    const income = monthTransactions.filter(t => t.type === 'income').reduce((s, t) => s + signedAmount(t), 0);
    const expense = monthTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + signedAmount(t), 0);
    return { income, expense, net: income - expense };
  }, [monthTransactions]);

  const yearSummary = useMemo(() => {
    const yr = currentDate.getFullYear();
    const yrTxs = transactions.filter(t => {
      const d = parseISO(t.date);
      return d.getFullYear() === yr && t.type !== 'transfer';
    });
    const inc = yrTxs.filter(t => t.type === 'income').reduce((s, t) => s + signedAmount(t), 0);
    const exp = yrTxs.filter(t => t.type === 'expense').reduce((s, t) => s + signedAmount(t), 0);
    return { income: inc, expense: exp, net: inc - exp };
  }, [transactions, currentDate]);

  const displaySummary = activeTab === 'month' ? yearSummary : summary;

  // For calendar / selected day display
  const displayTransactions = useMemo(() => {
    if (activeTab === 'calendar' && selectedDay) {
      return transactions
        .filter(t => isSameDay(parseISO(t.date), selectedDay))
        .sort((a, b) => b.date.localeCompare(a.date));
    }
    return monthTransactions;
  }, [activeTab, selectedDay, monthTransactions, transactions]);

  const sections = useMemo(() => {
    const base = activeTab === 'calendar' && selectedDay ? displayTransactions : monthTransactions;
    const toGroup = filterType === 'all' ? base : base.filter(t => t.type === filterType);
    return groupByDate(toGroup).map(g => ({ title: g.label, date: g.date, data: g.items }));
  }, [displayTransactions, monthTransactions, activeTab, selectedDay, filterType]);

  // Header navigation arrow behavior
  const isMonthView = activeTab === 'month';
  const headerTitle = isMonthView
    ? format(currentDate, 'yyyy', { locale: dateLocale() })
    : formatMonthYearShort(currentDate);

  const goBack = () => setCurrentDate(d => isMonthView ? new Date(d.getFullYear() - 1, d.getMonth()) : subMonths(d, 1));
  const goForward = () => setCurrentDate(d => isMonthView ? new Date(d.getFullYear() + 1, d.getMonth()) : addMonths(d, 1));

  // A horizontal swipe on the calendar turns the month: left for the next, right for the previous.
  // Only a clearly horizontal move is taken, so the vertical scroll of the day list still works.
  const swipeMonthRef = useRef<(dir: 1 | -1) => void>(() => {});
  swipeMonthRef.current = dir => {
    haptic.selection();
    setSelectedDay(null);
    setCurrentDate(d => (dir > 0 ? addMonths(d, 1) : subMonths(d, 1)));
  };
  const calendarSwipe = useMemo(() => {
    const isHorizontal = (_: GestureResponderEvent, g: PanResponderGestureState) =>
      Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 2;
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: isHorizontal,
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) < 60) return;
        swipeMonthRef.current(g.dx < 0 ? 1 : -1);
      },
    });
  }, []);

  return (
    <SafeAreaView style={styles.safe} edges={inTabs ? ['top'] : ['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      {/* Account bar: only when showing one account's operations */}
      {accountId && (
        <View style={styles.accountBar}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.iconBtn}>
            <MaterialIcons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.accountBarName} numberOfLines={1}>{account?.name ?? tr('Счёт удалён')}</Text>
            {account && (
              <Text style={[styles.accountBarBalance, { color: account.balance < 0 || account.assetType === 'liability' ? colors.liability : colors.asset }]}>
                {formatAmount(account.assetType === 'liability' ? Math.abs(account.balance) : account.balance, withSymbol(settings, account.currency))}
              </Text>
            )}
          </View>
          {account && (
            <TouchableOpacity
              onPress={() => navigation.navigate('EditAccount', { accountId })}
              style={styles.iconBtn}
              accessibilityLabel={tr('Редактировать счёт')}
            >
              <MaterialIcons name="edit" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Person bar: one person's debt (Счета → Долги по людям) */}
      {personMode && (() => {
        const name = person || tr('Без имени');
        const balance = personDebt?.balance ?? 0;
        const settled = Math.abs(balance) < 0.5;
        return (
          <View style={styles.accountBar}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.iconBtn}>
              <MaterialIcons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.accountBarName} numberOfLines={1}>{name}</Text>
              <Text style={[styles.accountBarBalance, { color: settled ? colors.textSecondary : balance > 0 ? colors.asset : colors.liability }]} numberOfLines={2}>
                {settled ? tr('Долг закрыт')
                  : `${!person ? tr('Не распределено по людям') : balance > 0 ? tr('{person} должен вам', { person: name }) : tr('Вы должны: {person}', { person: name })}: ${formatAmount(Math.abs(balance), settings)}`}
              </Text>
            </View>
          </View>
        );
      })()}

      {/* Header */}
      <View style={styles.header} ref={tourMonth} collapsable={false}>
        {choosing ? (
          <>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Отменить выбор')} hitSlop={8} onPress={() => setChosen(null)} style={styles.arrow}>
              <MaterialIcons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.monthTitle, { flex: 1 }]}>{tr('Выбрано: {count}', { count: chosen!.size })}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Удалить')} hitSlop={8} onPress={deleteChosen} style={styles.iconBtn}>
              <MaterialIcons name="delete-outline" size={24} color={colors.expense} />
            </TouchableOpacity>
          </>
        ) : searchMode ? (
          <>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={closeSearch} style={styles.arrow}>
              <MaterialIcons name="arrow-back" size={24} color={colors.text} />
            </TouchableOpacity>
            <TextInput
              ref={searchRef}
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={tr('Категория, заметка, счёт, человек…')}
              placeholderTextColor={colors.textTertiary}
              autoCorrect={false}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Очистить')} hitSlop={8} onPress={() => setSearchQuery('')} style={styles.iconBtn}>
                <MaterialIcons name="cancel" size={20} color={colors.textTertiary} />
              </TouchableOpacity>
            )}
          </>
        ) : (
          <>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Предыдущий период')} hitSlop={8} onPress={goBack} style={styles.arrow}>
              <MaterialIcons name="chevron-left" size={28} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setMonthPicker(true)} style={styles.monthBtn} accessibilityRole="button">
              <Text style={styles.monthTitle}>{headerTitle}</Text>
              <MaterialIcons name="arrow-drop-down" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Следующий период')} hitSlop={8} onPress={goForward} style={styles.arrowRight}>
              <MaterialIcons name="chevron-right" size={28} color={colors.text} />
            </TouchableOpacity>
            <View style={styles.headerIcons} ref={tourTools} collapsable={false}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Поиск')} hitSlop={8} style={styles.iconBtn} onPress={openSearch}>
                <MaterialIcons name="search" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Фильтр')} hitSlop={8} style={[styles.iconBtn, { position: 'relative' }]} onPress={() => setFilterModal(true)}>
                <MaterialIcons name="tune" size={22} color={filterType !== 'all' ? colors.primary : colors.textSecondary} />
                {filterType !== 'all' && <View style={styles.filterDot} />}
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>

      {/* Sub-tabs */}
      <View style={styles.tabScroll}>
        <View style={styles.tabs} ref={tourSubtabs} collapsable={false}>
          {SUB_TABS.map(tab => (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tabBtn, activeTab === tab.key && styles.tabBtnActive]}
              activeOpacity={0.7}
              onPress={() => { if (activeTab !== tab.key) haptic.selection(); setActiveTab(tab.key); setSelectedDay(null); }}
            >
              <Text style={[styles.tabLabel, activeTab === tab.key && styles.tabLabelActive]}>
                {tr(tab.label)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Summary Row */}
      <View style={styles.summaryRow} ref={tourSummary} collapsable={false}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLbl}>{tr('Доход')}</Text>
          <Text style={[styles.summaryAmt, { color: colors.income }]}>
            {formatAmount(displaySummary.income, settings)}
          </Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLbl}>{tr('Расход')}</Text>
          <Text style={[styles.summaryAmt, { color: colors.expense }]}>
            {formatAmount(displaySummary.expense, settings)}
          </Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLbl}>{tr('Баланс')}</Text>
          <Text style={[styles.summaryAmt, { color: displaySummary.net >= 0 ? colors.income : colors.expense }]}>
            {formatAmount(displaySummary.net, settings)}
          </Text>
        </View>
      </View>

      {/* The month at a glance, on the main list only (not for one account, not while searching). */}
      {onTab && !searchMode && activeTab === 'day' && isSameMonth(currentDate, new Date()) && settings.planBarEnabled !== false && <MonthPlanBar />}
      {onTab && !searchMode && activeTab === 'day' && settings.bankInputEnabled && draftCount > 0 && (
        <TouchableOpacity style={styles.draftBar} onPress={() => navigation.navigate('BankDrafts')} activeOpacity={0.7} accessibilityRole="button">
          <MaterialIcons name="notifications-active" size={18} color={colors.primary} />
          <Text style={styles.draftText}>{tr('Из уведомлений банка: {count}', { count: draftCount })}</Text>
          <Text style={[styles.draftText, { flex: 0, color: colors.primary, fontWeight: '600' }]}>{tr('Проверить')}</Text>
        </TouchableOpacity>
      )}

      {/* Content by tab */}
      {activeTab === 'calendar' ? (
        <View style={{ flex: 1 }} {...calendarSwipe.panHandlers}>
          <CalendarView
            currentMonth={currentDate}
            transactions={monthTransactions}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            settings={settings}
            accountId={accountId}
            itemProps={itemProps}
          />
        </View>
      ) : activeTab === 'month' ? (
        <MonthView currentYear={currentDate} transactions={transactions} settings={settings}
          onSelectMonth={m => { haptic.selection(); setCurrentDate(m); setSelectedDay(null); setActiveTab('day'); }} />
      ) : activeTab === 'summary' ? (
        <SummaryView currentMonth={currentDate} transactions={monthTransactions} allTransactions={transactions} settings={settings} onNavigateBudgets={() => navigation.navigate('Budgets')}
          onExport={() => navigation.navigate('Export', {
            from: format(startOfMonth(currentDate), 'yyyy-MM-dd'),
            to: format(endOfMonth(currentDate), 'yyyy-MM-dd'),
            accountId,
          })} />
      ) : searchMode ? (
        // Search results view
        searchQuery.trim().length === 0 ? (
          <View style={styles.empty}>
            <MaterialIcons name="search" size={56} color={colors.textTertiary} />
            <Text style={styles.emptyText}>{tr('Начните вводить запрос')}</Text>
            {people.length > 0 && (
              <View style={styles.peopleBox}>
                <Text style={styles.peopleTitle}>{tr('Долги: с кем')}</Text>
                <View style={styles.peopleChips}>
                  {people.map(p => (
                    <TouchableOpacity key={p} style={styles.personChip} onPress={() => setSearchQuery(p)}>
                      <MaterialIcons name="person-outline" size={16} color={colors.primary} />
                      <Text style={styles.personChipText} numberOfLines={1}>{p}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
          </View>
        ) : searchResults.length === 0 ? (
          <View style={styles.empty}>
            <MaterialIcons name="search-off" size={56} color={colors.textTertiary} />
            <Text style={styles.emptyText}>{tr('Ничего не найдено')}</Text>
          </View>
        ) : (
          <>
            <Text style={styles.searchCount}>{searchResults.length} {tr('операций')}</Text>
            <SectionList
              sections={groupByDate(searchResults).map(g => ({ title: g.label, date: g.date, data: g.items }))}
              keyExtractor={item => item.id}
              renderSectionHeader={({ section }) => (
                <DayHeader section={section} transactions={section.data} settings={settings} accountId={accountId} currency={account?.currency} />
              )}
              renderItem={({ item, index, section }) => (
                <View style={[styles.groupRow, index === 0 && styles.groupFirst, index === section.data.length - 1 && styles.groupLast]}>
                  <TransactionItem
                    transaction={item}
                    accountId={accountId}
                    {...itemProps(item)}
                  />
                  {index < section.data.length - 1 && <View style={styles.separator} />}
                </View>
              )}
              renderSectionFooter={() => <View style={{ height: spacing.md }} />}
              stickySectionHeadersEnabled={false}
              contentContainerStyle={{ paddingTop: spacing.sm, paddingBottom: 160 }}
            />
          </>
        )
      ) : (
        // Day view
        sections.length === 0 ? (
          <View style={styles.empty}>
            <MaterialIcons name="receipt-long" size={56} color={colors.textTertiary} />
            <Text style={styles.emptyText}>{tr('Нет операций')}</Text>
          </View>
        ) : (
          <SectionList
            sections={sections}
            keyExtractor={item => item.id}
            renderSectionHeader={({ section }) => (
              <DayHeader section={section} transactions={section.data} settings={settings} accountId={accountId} currency={account?.currency} />
            )}
            renderItem={({ item, index, section }) => (
              <View style={[styles.groupRow, index === 0 && styles.groupFirst, index === section.data.length - 1 && styles.groupLast]}>
                <TransactionItem
                  transaction={item}
                  accountId={accountId}
                  {...itemProps(item)}
                />
                {index < section.data.length - 1 && <View style={styles.separator} />}
              </View>
            )}
            renderSectionFooter={() => <View style={{ height: spacing.md }} />}
            stickySectionHeadersEnabled={false}
            contentContainerStyle={{ paddingTop: spacing.sm, paddingBottom: 160 }}
            showsVerticalScrollIndicator={false}
          />
        )
      )}

      {/* Add buttons, each can be turned off in Настройки → Способы заполнения (one way of input
          always stays on). The big button is "+" or, without it, the first method left; one extra
          button sits next to it (the microphone first), the rest, favourites last, stack above. */}
      {!choosing && (() => {
        type Method = { key: string; icon: string; label: string; short: string; onPress: () => void; ref?: any };
        // On a person's page the form opens as a transfer to the «Долг» account, with the name filled in.
        const debtTo = personMode
          ? [transactions[0]?.toAccountId, transactions[0]?.accountId].find(id => isDebtAccount(allAccounts.find(a => a.id === id)))
            ?? (allAccounts.find(a => a.type === 'debt') ?? allAccounts.find(a => isDebtAccount(a)))?.id
          : undefined;
        const form: Method = {
          key: 'add', icon: 'add', label: tr('Добавить операцию'), short: tr('Форма'),
          onPress: () => navigation.navigate('AddTransaction', personMode
            ? { prefill: { type: 'transfer', toAccountId: debtTo, person: person || undefined } }
            : accountId ? { accountId } : undefined),
        };
        const extras: Method[] = [];
        if (micOn) extras.push({ key: 'mic', icon: 'mic', label: tr('Голосовой ввод операции'), short: tr('Голосом'), onPress: () => setVoiceVisible(true), ref: tourMic });
        if (receiptOn) extras.push({ key: 'receipt', icon: 'receipt-long', label: tr('Чек по фото'), short: tr('Чек по фото'), onPress: () => navigation.navigate('Receipt', accountId ? { accountId } : undefined) });
        if (lineOn) extras.push({ key: 'line', icon: 'short-text', label: tr('Ввод операции одной строкой'), short: tr('Одной строкой'), onPress: () => setLineVisible(true) });
        if (stepOn) extras.push({ key: 'step', icon: 'touch-app', label: tr('Пошаговый ввод операции'), short: tr('Пошагово'), onPress: () => navigation.navigate('StepAdd', accountId ? { accountId } : undefined), ref: tourStep });
        const fav: Method | null = settings.favoritesEnabled !== false
          ? { key: 'fav', icon: 'star', label: tr('Избранное'), short: tr('Избранное'), onPress: () => setFavModal(true) }
          : null;
        const button = (b: Method) => (
          <PressableScale key={b.key} ref={b.ref} style={styles.fabSecondary} feedback="light" onPress={b.onPress}
            accessibilityRole="button" accessibilityLabel={b.label}>
            <MaterialIcons name={b.icon as any} size={24} color={colors.primary} />
          </PressableScale>
        );

        // One button that opens the list of every method that is on.
        const all = [...(formOn || extras.length === 0 ? [form] : []), ...extras, ...(fav ? [fav] : [])];
        if (settings.inputButtonsMode === 'menu' && all.length > 1) {
          const run = (m: Method) => { setFabOpen(false); m.onPress(); };
          return (
            <>
              {fabOpen && <TouchableOpacity style={styles.fabScrim} activeOpacity={1} onPress={() => setFabOpen(false)} accessibilityLabel={tr('Закрыть')} />}
              <View style={[styles.fabArea, fabLift]} pointerEvents="box-none">
                {fabOpen && [...all].reverse().map(m => (
                  <TouchableOpacity key={m.key} style={styles.fabMenuItem} activeOpacity={0.7} onPress={() => run(m)}
                    accessibilityRole="button" accessibilityLabel={m.label}>
                    <View style={styles.fabMenuLabel}><Text style={styles.fabMenuText}>{m.short}</Text></View>
                    <View style={[styles.fabSecondary, { marginRight: 4 }]}>
                      <MaterialIcons name={m.icon as any} size={24} color={colors.primary} />
                    </View>
                  </TouchableOpacity>
                ))}
                <PressableScale ref={tourAdd} style={styles.fab} feedback="light" onPress={() => setFabOpen(o => !o)}
                  accessibilityRole="button" accessibilityLabel={fabOpen ? tr('Закрыть') : tr('Добавить операцию')}>
                  <MaterialIcons name={fabOpen ? 'close' : 'add'} size={30} color={colors.white} />
                </PressableScale>
              </View>
            </>
          );
        }

        const main = formOn || extras.length === 0 ? form : extras.shift()!;
        if (fav) extras.push(fav);
        const [beside, ...above] = extras;
        return (
          <View style={[styles.fabArea, fabLift]} pointerEvents="box-none">
            {above.map(b => <View key={b.key} style={styles.fabAbove}>{button(b)}</View>)}
            <View style={styles.fabRow} pointerEvents="box-none">
              {beside && button(beside)}
              <PressableScale
                ref={tourAdd}
                style={styles.fab}
                feedback="light"
                onPress={main.onPress}
                accessibilityRole="button"
                accessibilityLabel={main.label}
              >
                <MaterialIcons name={main.icon as any} size={main.key === 'add' ? 30 : 26} color={colors.white} />
              </PressableScale>
            </View>
          </View>
        );
      })()}
      <VoiceInputModal visible={voiceVisible} onClose={() => setVoiceVisible(false)} defaultAccountId={accountId} />
      <VoiceInputModal textOnly visible={lineVisible} onClose={() => setLineVisible(false)} defaultAccountId={accountId} />

      {/* Favorites Modal */}
      <Modal visible={favModal} transparent animationType="slide" onRequestClose={() => setFavModal(false)}>
        <TouchableOpacity style={styles.favOverlay} onPress={() => setFavModal(false)} activeOpacity={1}>
          <View style={[styles.favSheet, padBottom(styles.favSheet, insets.bottom)]} onStartShouldSetResponder={() => true}>
            <View style={styles.grabber} />
            <View style={styles.favHeader}>
              <Text style={styles.favTitle}>{tr('Избранное')}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Закрыть')} hitSlop={8} onPress={() => setFavModal(false)}>
                <MaterialIcons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            {favorites.length === 0 ? (
              <View style={{ alignItems: 'center', padding: 32, gap: 12 }}>
                <MaterialIcons name="star-border" size={48} color={colors.textTertiary} />
                <Text style={{ fontSize: fontSize.md, color: colors.textSecondary }}>{tr('Нет избранных операций')}</Text>
                <Text style={{ fontSize: fontSize.sm, color: colors.textTertiary, textAlign: 'center' }}>
                  {tr('Откройте любую операцию и нажмите ★ вверху')}
                </Text>
              </View>
            ) : (
              <ScrollView>
                {favorites.map(tx => {
                  const cat = getCategoryById(tx.categoryId);
                  return (
                    <TouchableOpacity
                      key={tx.id}
                      style={styles.favItem}
                      onPress={() => {
                        setFavModal(false);
                        navigation.navigate('AddTransaction', {
                          prefill: {
                            type: tx.type,
                            amount: tx.amount,
                            categoryId: tx.categoryId,
                            accountId: tx.accountId,
                            note: tx.note,
                            from: 'favorite',
                          },
                        });
                      }}
                    >
                      <View style={[styles.favDot, { backgroundColor: cat?.color ?? colors.textTertiary }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.favItemName}>{cat?.name ?? '—'}</Text>
                        {tx.note ? <Text style={styles.favItemNote} numberOfLines={1}>{tx.note}</Text> : null}
                        {tx.recurring && tx.recurring !== 'none' ? (
                          <Text style={[styles.favItemNote, { color: colors.primary }]} numberOfLines={1}>
                            ↻ {periodLabel(tx.recurring).toLowerCase()}{tx.recurringNext ? tr(', следующая {v0}', { v0: new Date(tx.recurringNext).toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' }) }) : ''}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={[styles.favItemAmt, { color: tx.type === 'income' ? colors.income : colors.expense }]}>
                        {tx.type === 'income' ? '+' : '-'}{formatAmount(tx.amount, withSymbol(settings, tx.currency))}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Filter Modal */}
      {filterModal && (
        <TouchableOpacity style={styles.filterOverlay} activeOpacity={1} onPress={() => setFilterModal(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.filterSheet} onPress={() => {}}>
            <View style={[styles.grabber, { marginTop: -spacing.sm }]} />
            <Text style={styles.filterTitle}>{tr('Фильтр')}</Text>
            <Text style={styles.filterSection}>{tr('Тип операции')}</Text>
            {(['all', 'income', 'expense', 'transfer'] as const).map(t => (
              <TouchableOpacity
                key={t}
                style={[styles.filterRow, filterType === t && styles.filterRowActive]}
                onPress={() => { if (filterType !== t) haptic.selection(); setFilterType(t); setFilterModal(false); }}
              >
                <MaterialIcons
                  name={t === 'all' ? 'list' : t === 'income' ? 'arrow-upward' : t === 'expense' ? 'arrow-downward' : 'sync-alt'}
                  size={20}
                  color={filterType === t ? colors.primary : colors.textSecondary}
                />
                <Text style={[styles.filterRowText, filterType === t && { color: colors.primary }]}>
                  {t === 'all' ? tr('Все') : t === 'income' ? tr('Доходы') : t === 'expense' ? tr('Расходы') : tr('Переводы')}
                </Text>
                {filterType === t && <MaterialIcons name="check" size={18} color={colors.primary} />}
              </TouchableOpacity>
            ))}
          </TouchableOpacity>
        </TouchableOpacity>
      )}
      <MonthYearPicker visible={monthPicker} value={currentDate} yearOnly={isMonthView} onClose={() => setMonthPicker(false)}
        onSelect={d => setCurrentDate(isMonthView ? new Date(d.getFullYear(), currentDate.getMonth(), 1) : d)} />
    </SafeAreaView>
  );
}

// Day section header: the date and what the day came to, with a sign.
function DayHeader({ section, transactions, settings, accountId, currency }: { section: any; transactions: Transaction[]; settings: any; accountId?: string; currency?: string }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // On an account's page: everything that moved its money, transfers in and out included, in its
  // currency. On the tab: income minus expense, since a transfer between own accounts nets out.
  // A «Долг» account only moves money between the user and people: no day total with a sign.
  const debtPage = useAccountsStore(s => !!accountId && isDebtAccount(s.accounts.find(a => a.id === accountId)));
  const net = debtPage ? 0 : Math.round(transactions.reduce((s, t) => s + (accountId ? effectOn(t, accountId)
    : t.type === 'income' ? signedAmount(t) : t.type === 'expense' ? -signedAmount(t) : 0), 0) * 100) / 100;
  const d = parseISO(section.date);
  const dayNum = formatDayNum(d);
  const weekday = formatWeekday(d).toUpperCase();

  return (
    <View style={styles.dayHeader}>
      <View style={styles.dayLeft}>
        <Text style={styles.dayNum}>{dayNum}</Text>
        <View style={styles.dayBadge}>
          <Text style={styles.dayBadgeText}>{weekday}</Text>
        </View>
        <Text style={styles.dayDateText}>{format(d, 'MM.yyyy')}</Text>
      </View>
      <View style={styles.dayTotals}>
        {net !== 0 && (
          <Text style={[styles.dayTotal, { color: net > 0 ? colors.income : colors.expense }]}>
            {net > 0 ? '+' : '-'}{formatAmount(Math.abs(net), accountId ? withSymbol(settings, currency) : settings)}
          </Text>
        )}
      </View>
    </View>
  );
}

// Month view: year with monthly/weekly breakdown
function MonthView({ currentYear, transactions, settings, onSelectMonth }: { currentYear: Date; transactions: Transaction[]; settings: any; onSelectMonth: (month: Date) => void }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const year = currentYear.getFullYear();
  const months = Array.from({ length: 12 }, (_, i) => new Date(year, i, 1));

  const getMonthData = (month: Date) => {
    const mt = transactions.filter(t => {
      const d = parseISO(t.date);
      return d.getFullYear() === year && d.getMonth() === month.getMonth() && t.type !== 'transfer';
    });
    const income = mt.filter(t => t.type === 'income').reduce((s, t) => s + signedAmount(t), 0);
    const expense = mt.filter(t => t.type === 'expense').reduce((s, t) => s + signedAmount(t), 0);
    return { income, expense, net: income - expense };
  };

  const yearIncome = months.reduce((s, m) => s + getMonthData(m).income, 0);
  const yearExpense = months.reduce((s, m) => s + getMonthData(m).expense, 0);
  const yearNet = yearIncome - yearExpense;

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: spacing.sm, paddingBottom: 160 }}>
      {months.map(month => {
        const { income, expense, net } = getMonthData(month);
        const rawName = format(month, 'LLLL', { locale: dateLocale() });
        const monthName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
        const monthRange = `${format(startOfMonth(month), '01.MM')} ~ ${format(endOfMonth(month), 'dd.MM')}`;
        const isCurrentMonth = month.getMonth() === new Date().getMonth() && year === new Date().getFullYear();
        return (
          <TouchableOpacity key={month.getMonth()} activeOpacity={0.6} onPress={() => onSelectMonth(month)}
            style={[styles.monthRow, month.getMonth() === 0 && styles.groupFirst, month.getMonth() === 11 && [styles.groupLast, { borderBottomWidth: 0 }], isCurrentMonth && styles.monthRowCurrent]}>
            <View style={styles.monthLeft}>
              <Text style={[styles.monthName, isCurrentMonth && { color: colors.primary }]}>{monthName}</Text>
              <Text style={styles.monthRange}>{monthRange}</Text>
            </View>
            <View style={styles.monthRight}>
              {income > 0 && <Text style={[styles.monthAmt, { color: colors.income }]}>{formatAmount(income, settings)}</Text>}
              {expense > 0 && <Text style={[styles.monthAmt, { color: colors.expense }]}>{formatAmount(expense, settings)}</Text>}
              {(income > 0 || expense > 0) && <Text style={[styles.monthNet, { color: net >= 0 ? colors.income : colors.expense }]}>{formatAmount(net, settings)}</Text>}
            </View>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

// Summary view (Итог)
function SummaryView({ currentMonth, transactions, allTransactions, settings, onNavigateBudgets, onExport }: any) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const income = transactions.filter((t: Transaction) => t.type === 'income').reduce((s: number, t: Transaction) => s + signedAmount(t), 0);
  const expense = transactions.filter((t: Transaction) => t.type === 'expense').reduce((s: number, t: Transaction) => s + signedAmount(t), 0);

  const prevMonthStart = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
  const prevTransactions = (allTransactions as Transaction[]).filter(t =>
    isSameMonth(parseISO(t.date), prevMonthStart),
  );
  const prevExpense = prevTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + signedAmount(t), 0);
  const expenseChange = prevExpense > 0 ? Math.round((expense / prevExpense) * 100) : 0;

  const monthLabel = `${format(startOfMonth(currentMonth), 'dd.MM.yyyy')} ~ ${format(endOfMonth(currentMonth), 'dd.MM.yyyy')}`;

  // The month's limit (by the chosen budget mode) against everything spent in the month.
  const allBudgets = useBudgetsStore(s => s.budgets);
  const cats = useCategoriesStore(s => s.customCategories);
  const totalLimit = useMemo(() => monthlyLimit(settings, allBudgets, currentMonth), [settings, allBudgets, currentMonth, cats]);
  const totalSpent = expense;
  const budgetPercent = totalLimit > 0 ? Math.min(totalSpent / totalLimit, 1) : 0;

  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: spacing.lg, paddingBottom: 100 }}>
      {/* Budget card */}
      <TouchableOpacity style={styles.summarySection} onPress={onNavigateBudgets}>
        <View style={styles.summarySectionRow}>
          <MaterialIcons name="pie-chart" size={20} color={colors.textSecondary} />
          <Text style={styles.summarySectionTitle}>{tr('Бюджет / Лимит')}</Text>
          <View style={styles.summarySectionLink}>
            <Text style={styles.summarySectionLinkText}>{tr('Подробнее')}</Text>
            <MaterialIcons name="chevron-right" size={18} color={colors.textSecondary} />
          </View>
        </View>
        {totalLimit > 0 ? (
          <>
            <View style={styles.summaryStatRow}>
              <Text style={styles.summaryStatLabel}>{tr('Потрачено / Лимит')}</Text>
              <Text style={[styles.summaryStatValue, { color: budgetPercent >= 1 ? colors.expense : colors.text }]}>
                {formatAmount(totalSpent, settings)} / {formatAmount(totalLimit, settings)}
              </Text>
            </View>
            <View style={[styles.barBg, { marginTop: spacing.sm }]}>
              <View style={[styles.barFill, {
                width: `${budgetPercent * 100}%` as any,
                backgroundColor: budgetPercent >= 1 ? colors.expense : budgetPercent >= 0.8 ? colors.warning : colors.success,
              }]} />
            </View>
            <Text style={[styles.summaryStatLabel, { textAlign: 'right', marginTop: 4 }]}>{Math.round(budgetPercent * 100)}%</Text>
          </>
        ) : (
          <Text style={[styles.summaryStatLabel, { marginTop: spacing.sm }]}>{tr('Лимит не задан — нажмите, чтобы задать')}</Text>
        )}
      </TouchableOpacity>

      {/* Assets summary */}
      <View style={[styles.summarySection, { marginTop: spacing.md }]}>
        <View style={styles.summarySectionRow}>
          <MaterialIcons name="account-balance-wallet" size={20} color={colors.textSecondary} />
          <Text style={styles.summarySectionTitle}>{tr('Счета')}</Text>
          <Text style={styles.summarySectionRange}>{monthLabel}</Text>
        </View>
        <View style={styles.summaryStatRow}>
          <Text style={styles.summaryStatLabel}>{tr('Расходы в сравнении с прошлым месяцем')}</Text>
          <Text style={[styles.summaryStatValue, { color: colors.expense }]}>{expenseChange}%</Text>
        </View>
        <View style={styles.summaryStatRow}>
          <Text style={styles.summaryStatLabel}>{tr('Доход')}</Text>
          <Text style={[styles.summaryStatValue, { color: colors.income }]}>{formatAmount(income, settings)}</Text>
        </View>
        <View style={styles.summaryStatRow}>
          <Text style={styles.summaryStatLabel}>{tr('Расход')}</Text>
          <Text style={[styles.summaryStatValue, { color: colors.expense }]}>{formatAmount(expense, settings)}</Text>
        </View>
      </View>

      {/* Export */}
      <TouchableOpacity style={styles.exportBtn} onPress={onExport}>
        <MaterialIcons name="file-download" size={20} color={colors.success} />
        <Text style={styles.exportText}>{tr('Выгрузить в Excel')}</Text>
        <MaterialIcons name="chevron-right" size={18} color={colors.textTertiary} />
      </TouchableOpacity>
    </ScrollView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  arrow: { padding: spacing.sm, paddingLeft: spacing.sm + 4 },
  arrowRight: { padding: spacing.sm },
  monthTitle: { ...T.headline, color: colors.text },
  monthBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  headerIcons: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', paddingRight: spacing.sm },
  iconBtn: { padding: spacing.sm },
  // Segmented control: a filled track with the selected segment raised on a card.
  tabScroll: { flexGrow: 0, flexShrink: 0, marginBottom: spacing.sm },
  tabs: { flexDirection: 'row', marginHorizontal: spacing.md, padding: 2, borderRadius: 9, backgroundColor: colors.fill },
  // The segments share the full width of the screen.
  tabBtn: { flex: 1, paddingHorizontal: 4, paddingVertical: 6, borderRadius: 7, alignItems: 'center' },
  tabBtnActive: { backgroundColor: colors.scheme === 'light' ? colors.card : '#636366', ...shadow.sm },
  tabLabel: { ...T.footnote, color: colors.text, fontWeight: '500', textAlign: 'center' },
  tabLabelActive: { fontWeight: '600' },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
    paddingVertical: spacing.sm + 4,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
  },
  summaryDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: colors.border },
  summaryItem: { flex: 1, alignItems: 'center' },
  summaryLbl: { ...T.caption, color: colors.textSecondary },
  summaryAmt: { ...T.subhead, fontWeight: '600', marginTop: 2, fontVariant: ['tabular-nums'] },
  accountBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, paddingTop: spacing.xs, gap: spacing.xs },
  accountBarName: { ...T.title3, color: colors.text },
  accountBarBalance: { ...T.subhead, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: spacing.md + 4,
    paddingTop: spacing.sm,
    paddingBottom: 6,
  },
  dayLeft: { flexDirection: 'row', alignItems: 'baseline', gap: 6, flex: 1 },
  dayNum: { ...T.title3, fontWeight: '700', color: colors.text },
  dayBadge: {},
  dayBadgeText: { ...T.footnote, color: colors.textSecondary, fontWeight: '600' },
  dayDateText: { ...T.footnote, color: colors.textTertiary },
  dayTotals: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm + 2 },
  dayTotal: { ...T.footnote, fontWeight: '600', fontVariant: ['tabular-nums'] },
  // Rows of one day form an inset group: rounded on the first and last row only.
  groupRow: { marginHorizontal: spacing.md, backgroundColor: colors.card, overflow: 'hidden' },
  groupFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  groupLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: spacing.md + 30 + 12 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingBottom: 80,
  },
  emptyText: { ...T.title3, color: colors.textSecondary },
  emptyHint: { ...T.footnote, color: colors.textTertiary },
  fabArea: { position: 'absolute', right: spacing.lg, bottom: spacing.lg, alignItems: 'flex-end', gap: spacing.md - 4 },
  fabAbove: { width: 58, alignItems: 'center' },
  fabScrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.scrim },
  fabMenuItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  fabMenuLabel: { backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 6, ...shadow.sm },
  fabMenuText: { ...T.subhead, color: colors.text, fontWeight: '600' },
  fabRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md - 4 },
  fabSecondary: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.scheme === 'light' ? colors.card : colors.cardAlt,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow.md,
  },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
  },
  // Month view
  monthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  monthRowCurrent: { backgroundColor: `${colors.primary}18` },
  monthLeft: {},
  monthName: { ...T.headline, color: colors.text },
  monthRange: { ...T.caption, color: colors.textTertiary, marginTop: 2 },
  monthRight: { alignItems: 'flex-end', gap: 2 },
  monthAmt: { ...T.footnote, fontWeight: '600', fontVariant: ['tabular-nums'] },
  monthNet: { ...T.caption, fontWeight: '600', fontVariant: ['tabular-nums'] },
  // Summary view
  summarySection: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  summarySectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  summarySectionTitle: { ...T.headline, color: colors.text, flex: 1 },
  summarySectionRange: { fontSize: fontSize.xs, color: colors.textSecondary },
  summarySectionLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  summarySectionLinkText: { fontSize: fontSize.sm, color: colors.primary },
  summaryStatRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.xs },
  summaryStatLabel: { fontSize: fontSize.sm, color: colors.textSecondary, flex: 1, marginRight: spacing.md },
  summaryStatValue: { ...T.subhead, fontWeight: '600', fontVariant: ['tabular-nums'] },
  barBg: { height: 6, backgroundColor: colors.fill, borderRadius: radius.round, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: radius.round },
  peopleBox: { marginTop: spacing.lg, alignSelf: 'stretch', paddingHorizontal: spacing.lg },
  peopleTitle: { ...T.sectionHeader, color: colors.textSecondary, marginBottom: spacing.sm, textAlign: 'center' },
  peopleChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center' },
  personChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.round, backgroundColor: colors.primaryBg, maxWidth: 200 },
  personChipText: { fontSize: fontSize.sm, color: colors.primary },
  searchInput: {
    flex: 1, ...T.body, color: colors.text,
    paddingVertical: 8, paddingHorizontal: spacing.sm + 4,
    backgroundColor: colors.fill, borderRadius: radius.md, marginRight: spacing.sm,
  },
  searchCount: {
    fontSize: fontSize.xs, color: colors.textSecondary,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  filterDot: {
    position: 'absolute', top: 6, right: 6,
    width: 7, height: 7, borderRadius: 3.5,
    backgroundColor: colors.primary,
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.borderLight, marginTop: 6, marginBottom: 2 },
  draftBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.md, marginTop: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, borderRadius: radius.lg, backgroundColor: colors.card },
  draftText: { flex: 1, fontSize: fontSize.sm, color: colors.text },
  favOverlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  favSheet: { ...sheetWidth, backgroundColor: colors.surface, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, maxHeight: '65%', paddingBottom: 24 },
  favHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 4 },
  favTitle: { ...T.headline, color: colors.text },
  favItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 4, gap: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  favDot: { width: 10, height: 10, borderRadius: 5 },
  favItemName: { fontSize: fontSize.md, color: colors.text, fontWeight: '500' },
  favItemNote: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  favItemAmt: { fontSize: fontSize.md, fontWeight: '700' },
  filterOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: colors.scrim, justifyContent: 'flex-end',
  },
  filterSheet: {
    ...sheetWidth,
    backgroundColor: colors.surface, borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl, padding: spacing.lg, paddingBottom: 36,
  },
  filterTitle: { ...T.headline, color: colors.text, marginBottom: spacing.md, textAlign: 'center' },
  filterSection: { ...T.sectionHeader, color: colors.textSecondary, marginBottom: spacing.sm },
  filterRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    paddingVertical: spacing.md, borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
  },
  filterRowActive: { backgroundColor: `${colors.primary}18` },
  filterRowText: { flex: 1, fontSize: fontSize.md, color: colors.text },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  exportText: { ...T.body, flex: 1, color: colors.text },
});
}


