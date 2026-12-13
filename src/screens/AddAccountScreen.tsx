import React, { useMemo, useState } from 'react';
import { View, TextInput, TouchableOpacity, ScrollView, Switch, StyleSheet } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { useAccountsStore } from '../store/useAccountsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { Account, AssetType, AccountType, RootStackParamList } from '../types';
import { fontSize, spacing, radius, type as T } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { formatAmount } from '../utils/formatters';
import { tr } from '../i18n';
import { userCurrencies, addCurrency, currencySymbol, withSymbol } from '../utils/currency';
import { CurrencyPicker } from '../components/CurrencyPicker';

type EditRouteP = RouteProp<RootStackParamList, 'EditAccount'>;

const ACCOUNT_ICONS = [
  'account-balance-wallet', 'credit-card', 'savings', 'account-balance',
  'payment', 'monetization-on', 'currency-exchange', 'store',
];

const ACCOUNT_TYPES: { key: AccountType; label: string }[] = [
  { key: 'cash', label: 'Наличные' },
  { key: 'card', label: 'Карта' },
  { key: 'savings', label: 'Сбережения' },
  { key: 'investment', label: 'Инвестиции' },
  { key: 'loan', label: 'Кредит' },
  { key: 'debt', label: 'Долг' },
  { key: 'other', label: 'Другое' },
];

export function AddAccountScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation();
  const route = useRoute<EditRouteP>();
  const params = (route.params ?? {}) as any;
  const isEdit = 'accountId' in params;
  const existing = isEdit ? useAccountsStore.getState().getById(params.accountId) : undefined;
  // «Копировать счёт» opens a new account filled in from another one.
  const copied = !isEdit && params.copyFrom ? useAccountsStore.getState().getById(params.copyFrom) : undefined;
  const source = existing ?? copied;

  const groups = useAccountsStore(s => s.groups);
  const addAccount = useAccountsStore(s => s.add);
  const updateAccount = useAccountsStore(s => s.update);
  const settings = useSettingsStore(s => s.settings);

  const [name, setName] = useState(copied ? `${copied.name} ${tr('(копия)')}` : existing?.name ?? '');
  const [type, setType] = useState<AccountType>(source?.type ?? 'cash');
  const [groupId, setGroupId] = useState(source?.groupId ?? groups[0]?.id ?? '');
  const [assetType, setAssetType] = useState<AssetType>(source?.assetType ?? 'asset');
  // A copy starts empty: its money is not the copied account's.
  const [balance, setBalance] = useState(existing?.balance.toString() ?? '0');
  // The colour follows the account's side: assets are blue, liabilities red, in the preview,
  // the name and the icon alike.
  const color = assetType === 'liability' ? colors.liability : colors.asset;
  const [icon, setIcon] = useState(source?.icon ?? ACCOUNT_ICONS[0]);
  const [includeInTotal, setIncludeInTotal] = useState(source?.includeInTotal ?? true);
  const [note, setNote] = useState(source?.note ?? '');
  const [currency, setCurrency] = useState(source?.currency || settings.currency);
  const [pickCurrency, setPickCurrency] = useState(false);
  const currencyList = [...new Set([...userCurrencies(settings), currency])];

  const handleSave = () => {
    if (!name.trim()) return;
    const newBalance = parseFloat(balance) || 0;
    const data = {
      name: name.trim(), type, groupId, assetType,
      balance: newBalance, currency,
      color, icon, isDefault: false, includeInTotal, note, sortOrder: 0,
    };
    if (isEdit && existing) {
      const diff = Math.round((newBalance - existing.balance) * 100) / 100;
      // A new balance is reached by a correction operation, so the opening balance stays as it was
      // and the change is seen in the history.
      updateAccount(existing.id, { ...data, balance: existing.balance });
      navigation.goBack();
      if (Math.abs(diff) >= 0.01) {
        const addCorrection = (asIncomeOrExpense: boolean) => {
          const now = new Date().toISOString();
          useTransactionsStore.getState().add({
            type: asIncomeOrExpense ? (diff > 0 ? 'income' : 'expense') : 'adjustment',
            amount: asIncomeOrExpense ? Math.abs(diff) : diff,
            categoryId: asIncomeOrExpense ? (diff > 0 ? 'balance_adj_income' : 'balance_adj_expense') : 'balance_adj',
            accountId: existing.id,
            currency: currency !== settings.currency ? currency : undefined,
            note: tr('Корректировка'), detail: '',
            date: now, tags: [], createdAt: now, recurring: 'none',
          });
        };
        // Closing the question without an answer still records the correction, outside the totals.
        Alert.alert(
          tr('Корректировка остатка'),
          diff > 0 ? tr('Отразить корректировку как доход?') : tr('Отразить корректировку как расход?'),
          [
            { text: tr('НЕТ'), style: 'cancel', onPress: () => addCorrection(false) },
            { text: tr('ДА'), onPress: () => addCorrection(true) },
          ],
        );
      }
    } else {
      addAccount(data);
      navigation.goBack();
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />

      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{isEdit ? tr('Изменить счет') : tr('Новый счет')}</Text>
        <TouchableOpacity onPress={handleSave} style={styles.headerBtn}>
          <Text style={styles.saveText}>{tr('Сохранить')}</Text>
        </TouchableOpacity>
      </View>

      {/* Preview card */}
      <View style={[styles.previewCard, { backgroundColor: `${color}22`, borderColor: color }]}>
        <MaterialIcons name={icon as any} size={32} color={color} />
        <View>
          <Text style={[styles.previewName, { color }]}>{name || tr('Название счета')}</Text>
          <Text style={styles.previewBalance}>{formatAmount(parseFloat(balance) || 0, withSymbol(settings, currency))}</Text>
        </View>
      </View>

      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>

        {/* Name */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{tr('Название')}</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder={tr('Введите название')}
            placeholderTextColor={colors.textTertiary}
            autoFocus={!isEdit}
          />
        </View>

        {/* Group */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{tr('Группа')}</Text>
          <View style={styles.pillRow}>
            {groups.map(g => (
              <TouchableOpacity
                key={g.id}
                style={[styles.pill, groupId === g.id && styles.pillActive]}
                onPress={() => setGroupId(g.id)}
              >
                <Text style={[styles.pillText, groupId === g.id && styles.pillTextActive]}>{tr(g.name)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Asset type */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{tr('Тип')}</Text>
          <View style={styles.toggleRow}>
            <TouchableOpacity
              style={[styles.toggleBtn, assetType === 'asset' && { backgroundColor: colors.asset }]}
              onPress={() => setAssetType('asset')}
            >
              <Text style={[styles.toggleText, assetType === 'asset' && { color: colors.white }]}>{tr('Актив')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, assetType === 'liability' && { backgroundColor: colors.liability }]}
              onPress={() => setAssetType('liability')}
            >
              <Text style={[styles.toggleText, assetType === 'liability' && { color: colors.white }]}>{tr('Пассив')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Account type */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{tr('Категория счета')}</Text>
          <View style={styles.pillRow}>
            {ACCOUNT_TYPES.map(t => (
              <TouchableOpacity
                key={t.key}
                style={[styles.pill, type === t.key && styles.pillActive]}
                onPress={() => setType(t.key)}
              >
                <Text style={[styles.pillText, type === t.key && styles.pillTextActive]}>{tr(t.label)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Balance */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{isEdit ? tr('Текущий баланс') : tr('Начальный баланс')}</Text>
          <TextInput
            style={styles.input}
            value={balance}
            onChangeText={setBalance}
            // A zero is cleared on focus, so typing 20000 gives 20000, not 020000.
            onFocus={() => { if (parseFloat(balance) === 0) setBalance(''); }}
            onBlur={() => { if (!balance.trim()) setBalance('0'); }}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.textTertiary}
          />
        </View>

        {/* Currency */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{tr('Валюта счёта')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {currencyList.map(code => ({ code, symbol: currencySymbol(code) })).map(c => {
              const active = c.code === currency;
              return (
                <TouchableOpacity key={c.code} onPress={() => setCurrency(c.code)}
                  style={{ paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: 20, borderWidth: 1,
                    borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary : 'transparent' }}>
                  <Text style={{ fontSize: fontSize.sm, color: active ? colors.white : colors.text, fontWeight: active ? '700' : '400' }}>{c.symbol} {c.code}</Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity onPress={() => setPickCurrency(true)} accessibilityLabel={tr('Добавить валюту')}
              style={{ paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' }}>
              <MaterialIcons name="add" size={18} color={colors.primary} />
            </TouchableOpacity>
          </View>
          <CurrencyPicker visible={pickCurrency} title={tr('Добавить валюту')} selected={currency}
            onPick={code => { addCurrency(code); setCurrency(code); }} onClose={() => setPickCurrency(false)} />
          {currency !== settings.currency && (
            <Text style={{ fontSize: 12, color: colors.textTertiary }}>{tr('Баланс счёта ведётся в этой валюте, а в общих итогах пересчитывается в основную по курсам из настроек.')}</Text>
          )}
        </View>

        {/* Icons */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{tr('Иконка')}</Text>
          <View style={styles.iconRow}>
            {ACCOUNT_ICONS.map(ic => (
              <TouchableOpacity
                key={ic}
                style={[styles.iconOpt, ic === icon && { borderColor: color }]}
                onPress={() => setIcon(ic)}
              >
                <MaterialIcons name={ic as any} size={22} color={ic === icon ? color : colors.textSecondary} />
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Include in total */}
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>{tr('Учитывать в общем балансе')}</Text>
          <Switch
            value={includeInTotal}
            onValueChange={setIncludeInTotal}
            trackColor={{ true: colors.primary, false: colors.border }}
            thumbColor={colors.white}
          />
        </View>

        {/* Note */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{tr('Краткая информация')}</Text>
          <TextInput
            style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
            value={note}
            onChangeText={setNote}
            placeholder={tr('Например: ставка, номер договора, дата окончания, для чего счёт')}
            placeholderTextColor={colors.textTertiary}
            multiline
          />
          <Text style={{ fontSize: 12, color: colors.textTertiary, marginTop: 4 }}>{tr('Если заполнено, рядом со счётом появится значок ⓘ — нажмите на него, чтобы прочитать.')}</Text>
        </View>

      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  headerBtn: { padding: spacing.xs },
  headerTitle: { flex: 1, ...T.headline, color: colors.text, textAlign: 'center' },
  saveText: { ...T.headline, color: colors.primary },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  previewName: { fontSize: fontSize.lg, fontWeight: '700' },
  previewBalance: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  section: { gap: spacing.sm },
  sectionLabel: { fontSize: fontSize.sm, color: colors.textSecondary, fontWeight: '600' },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: fontSize.md,
    color: colors.text,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pill: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { fontSize: fontSize.sm, color: colors.textSecondary },
  pillTextActive: { color: colors.white, fontWeight: '600' },
  toggleRow: { flexDirection: 'row', gap: spacing.sm },
  toggleBtn: { flex: 1, paddingVertical: spacing.sm, borderRadius: radius.md, alignItems: 'center', backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  toggleText: { fontSize: fontSize.md, color: colors.textSecondary, fontWeight: '600' },
  iconRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  iconOpt: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.sm },
  switchLabel: { fontSize: fontSize.md, color: colors.text, flex: 1 },
});
}


