import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, TextInput, StyleSheet, Modal, Linking, AppState } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { Group, Row, SettingsHeader } from '../components/SettingsList';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { applyBankApps, readBankNotifications, useBankStore } from '../store/useBankStore';
import { bankNative } from '../utils/native';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { BankApp, RootStackParamList } from '../types';
import { tr } from '../i18n';

const LOOKS_LIKE_BANK = /bank|банк|kaspi|halyk|homebank|jusan|forte|freedom|bcc|bereke|eurasian|altyn|otbasy|тинькофф|сбер|т-банк|втб|альфа|revolut|wise|paypal/i;

/** «Из уведомлений банка»: the switch, the access to notifications, and the bank apps to listen to. */
export function BankInputScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const settings = useSettingsStore(s => s.settings);
  const update = useSettingsStore(s => s.update);
  const accounts = useAccountsStore(s => s.accounts);
  const { drafts, unknown, clearUnknown } = useBankStore();
  const [granted, setGranted] = useState(() => !!bankNative?.isBankAccessGranted());
  const [picking, setPicking] = useState(false);
  const [apps, setApps] = useState<{ pkg: string; label: string }[]>([]);
  const [query, setQuery] = useState('');
  const [accountFor, setAccountFor] = useState<BankApp | null>(null);
  const on = !!settings.bankInputEnabled;
  const chosen = settings.bankApps ?? [];

  // Back from the system settings: the access may have changed.
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => { if (s === 'active') setGranted(!!bankNative?.isBankAccessGranted()); });
    return () => sub.remove();
  }, []);

  const save = (patch: { bankInputEnabled?: boolean; bankApps?: BankApp[] }) => {
    update(patch);
    applyBankApps();
    if (patch.bankInputEnabled) readBankNotifications().catch(() => {});
  };

  const askAccess = () => Alert.alert(tr('Доступ к уведомлениям'),
    tr('Android откроет настройки. Включите доступ для MoneyDaily. Приложение читает уведомления только выбранных вами банков и только с суммой, разбирает их на телефоне и никуда не отправляет.'), [
      { text: tr('Отмена'), style: 'cancel' },
      { text: tr('Открыть настройки'), onPress: () => { bankNative?.openBankAccessSettings().catch(() => {}); } },
    ]);

  const toggle = (v: boolean) => {
    save({ bankInputEnabled: v });
    if (v && !granted) askAccess();
  };

  const openPicker = async () => {
    setPicking(true);
    const list = await bankNative?.listApps().catch(() => []) ?? [];
    setApps(list.sort((a, b) => Number(LOOKS_LIKE_BANK.test(b.label)) - Number(LOOKS_LIKE_BANK.test(a.label)) || a.label.localeCompare(b.label)));
  };
  const flip = (a: { pkg: string; label: string }) => save({
    bankApps: chosen.some(b => b.pkg === a.pkg) ? chosen.filter(b => b.pkg !== a.pkg) : [...chosen, { pkg: a.pkg, label: a.label }],
  });
  const shown = apps.filter(a => a.label.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Из уведомлений банка')} colors={colors} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }}>
        <Group colors={colors}
          footer={tr('Уведомление банка об оплате или поступлении становится черновиком. Операция появится, только когда вы её подтвердите. Уведомления разбираются на телефоне и никуда не отправляются.')}>
          <Row icon="notifications-active" tint="#FF9F0A" label={tr('Предлагать операции из уведомлений')} toggle={on} onToggle={toggle} colors={colors} last={!on} />
          {on && <Row icon="fact-check" tint="#0A84FF" label={tr('Черновики')} value={String(drafts.length)} onPress={() => navigation.navigate('BankDrafts')} colors={colors} last />}
        </Group>

        {on && (
          <Group colors={colors} title={tr('Доступ')}
            footer={granted ? undefined : tr('Если Android пишет, что настройка ограничена: откройте сведения о приложении, нажмите ⋮ вверху и выберите «Разрешить ограниченные настройки», затем вернитесь к доступу.')}>
            <Row icon={granted ? 'check-circle' : 'error-outline'} tint={granted ? '#30D158' : '#FF453A'} label={tr('Доступ к уведомлениям')}
              value={granted ? tr('Открыт') : tr('Закрыт')} onPress={askAccess} colors={colors} last={granted} />
            {!granted && <Row icon="info-outline" tint="#8E8E93" label={tr('Сведения о приложении')} onPress={() => { Linking.openSettings(); }} colors={colors} last />}
          </Group>
        )}

        {on && (
          <Group colors={colors} title={tr('Банки')}
            footer={tr('Нажмите на банк, чтобы выбрать, на какой счёт записывать его операции. Если в названии счёта есть последние 4 цифры карты, счёт определится сам.')}>
            {chosen.map(b => (
              <Row key={b.pkg} icon="account-balance" tint="#30D158" label={b.label}
                value={accounts.find(a => a.id === b.accountId)?.name ?? tr('Основной счёт')} onPress={() => setAccountFor(b)} colors={colors} />
            ))}
            <Row icon="add" tint="#0A84FF" label={tr('Выбрать приложения банков')} onPress={openPicker} colors={colors} last />
          </Group>
        )}

        {on && unknown.length > 0 && (
          <Group colors={colors} title={tr('Не распознаны')}
            footer={tr('Уведомления с суммой, которые не удалось разобрать. Нажмите, чтобы скопировать текст и передать разработчику: сначала уберите из него личное.')}>
            {unknown.map(u => (
              <TouchableOpacity key={u.id} style={styles.unknown} accessibilityRole="button"
                onPress={() => { Clipboard.setStringAsync(u.raw); Alert.alert(tr('Скопировано')); }}>
                <Text style={styles.unknownBank}>{u.bank}</Text>
                <Text style={styles.unknownText} numberOfLines={4}>{u.raw}</Text>
              </TouchableOpacity>
            ))}
            <Row icon="delete-outline" tint="#FF453A" label={tr('Очистить')} onPress={clearUnknown} colors={colors} last />
          </Group>
        )}
      </ScrollView>

      <Modal visible={picking} animationType="slide" onRequestClose={() => setPicking(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <SettingsHeader title={tr('Приложения банков')} colors={colors} onBack={() => setPicking(false)} />
          <TextInput style={styles.search} value={query} onChangeText={setQuery} placeholder={tr('Поиск')} placeholderTextColor={colors.textTertiary} autoCorrect={false} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: spacing.xxl }}>
            {shown.map(a => {
              const sel = chosen.some(b => b.pkg === a.pkg);
              return (
                <TouchableOpacity key={a.pkg} style={styles.app} onPress={() => flip(a)} accessibilityRole="checkbox" accessibilityState={{ checked: sel }}>
                  <Text style={styles.appLabel} numberOfLines={1}>{a.label}</Text>
                  <MaterialIcons name={sel ? 'check-box' : 'check-box-outline-blank'} size={24} color={sel ? colors.primary : colors.textTertiary} />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal visible={!!accountFor} transparent animationType="fade" onRequestClose={() => setAccountFor(null)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setAccountFor(null)}>
          <View style={styles.sheet} onStartShouldSetResponder={() => true}>
            <Text style={styles.sheetTitle}>{accountFor?.label}</Text>
            <ScrollView>
              {accounts.map(a => (
                <TouchableOpacity key={a.id} style={styles.app} onPress={() => {
                  save({ bankApps: chosen.map(b => (b.pkg === accountFor?.pkg ? { ...b, accountId: a.id } : b)) });
                  setAccountFor(null);
                }}>
                  <Text style={styles.appLabel} numberOfLines={1}>{a.name}</Text>
                  {accountFor?.accountId === a.id && <MaterialIcons name="check" size={22} color={colors.primary} />}
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity style={styles.app} onPress={() => { if (accountFor) flip(accountFor); setAccountFor(null); }}>
              <Text style={[styles.appLabel, { color: colors.expense }]}>{tr('Не следить за этим банком')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    search: { marginHorizontal: spacing.md, marginBottom: spacing.sm, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, color: colors.text, fontSize: fontSize.md },
    app: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, minHeight: 50, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    appLabel: { ...T.body, color: colors.text, flex: 1 },
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: spacing.lg },
    sheet: { backgroundColor: colors.card, borderRadius: radius.lg, maxHeight: '75%', overflow: 'hidden' },
    sheetTitle: { ...T.headline, color: colors.text, padding: spacing.md, textAlign: 'center' },
    unknown: { padding: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    unknownBank: { ...T.footnote, color: colors.textSecondary, marginBottom: 2 },
    unknownText: { ...T.subhead, color: colors.text },
  });
}
