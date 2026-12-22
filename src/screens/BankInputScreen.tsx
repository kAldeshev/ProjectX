import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, FlatList, TouchableOpacity, TextInput, StyleSheet, Modal, Linking, AppState } from 'react-native';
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
import { isBankApp } from '../data/bankApps';
import { BANK_COUNTRIES, countryName, searchable } from '../data/banks';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { BankApp, RootStackParamList } from '../types';
import { getLang, tr } from '../i18n';

type App = { pkg: string; label: string };
type PickRow = { key: string } & ({ head: string; count?: number; open?: boolean; code?: string } | { app: App; missing?: boolean } | { none: string } | { all: true });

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
  const [loaded, setLoaded] = useState(false);
  const [allApps, setAllApps] = useState(false);
  const [opened, setOpened] = useState<string[]>([]);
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
    setAllApps(false);
    setOpened([]);
    setQuery('');
    const list = await bankNative?.listApps().catch(() => []) ?? [];
    setApps(list.sort((a, b) => a.label.localeCompare(b.label)));
    setLoaded(true);
  };
  const flip = (a: { pkg: string; label: string }) => save({
    bankApps: chosen.some(b => b.pkg === a.pkg) ? chosen.filter(b => b.pkg !== a.pkg) : [...chosen, { pkg: a.pkg, label: a.label }],
  });

  // The banks on this phone, then the catalogue by country. A country found by its name is shown whole.
  const rows = useMemo<PickRow[]>(() => {
    if (!picking) return [];
    const q = searchable(query.trim());
    const here = new Set(apps.map(a => a.pkg));
    const lang = getLang();
    const countries = BANK_COUNTRIES.map(c => ({ c, name: countryName(c, lang), hit: !q || c.names.some(n => searchable(n).startsWith(q)) }))
      .sort((a, b) => Number(!!a.c.currency) - Number(!!b.c.currency) || a.name.localeCompare(b.name));
    const inCountry = new Set(q ? countries.filter(x => x.hit).flatMap(x => x.c.apps.map(a => a.pkg)) : []);
    // Banks only; the ones already chosen stay in the list whatever they are.
    const mine = [...apps, ...chosen.filter(b => !here.has(b.pkg))]
      .filter(a => (allApps || isBankApp(a) || chosen.some(b => b.pkg === a.pkg)) && (searchable(a.label).includes(q) || inCountry.has(a.pkg)));
    const out: PickRow[] = [{ key: 'mine', head: tr('На вашем телефоне') }, ...mine.map(a => ({ key: a.pkg, app: a, missing: !here.has(a.pkg) }))];
    if (loaded && !mine.length) out.push({ key: 'none', none: allApps || q ? tr('Ничего не найдено') : tr('Приложения банков не найдены') });
    if (loaded && !allApps) out.push({ key: 'all', all: true });
    for (const { c, name, hit } of countries) {
      const list = hit ? c.apps : c.apps.filter(a => searchable(a.label).includes(q));
      if (!list.length) continue;
      const open = !!q || opened.includes(c.code);
      out.push({ key: `c-${c.code}`, head: name, count: list.length, open, code: c.code });
      if (open) out.push(...list.map(a => ({ key: `${c.code}-${a.pkg}`, app: a, missing: !here.has(a.pkg) })));
    }
    return out;
  }, [picking, query, apps, chosen, allApps, loaded, opened]);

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
          <TextInput style={styles.search} value={query} onChangeText={setQuery} placeholder={tr('Страна или название банка')} placeholderTextColor={colors.textTertiary} autoCorrect={false} />
          <FlatList data={rows} keyExtractor={r => r.key} keyboardShouldPersistTaps="handled" initialNumToRender={20} contentContainerStyle={{ paddingBottom: spacing.xxl }}
            renderItem={({ item: r }) => {
              if ('all' in r) return (
                <TouchableOpacity style={styles.showAll} onPress={() => setAllApps(true)} accessibilityRole="button">
                  <Text style={styles.showAllText}>{tr('Нет вашего банка? Показать все приложения')}</Text>
                </TouchableOpacity>
              );
              if ('none' in r) return <Text style={styles.none}>{r.none}</Text>;
              if ('head' in r) return r.code && !query.trim() ? (
                <TouchableOpacity style={styles.country} accessibilityRole="button" accessibilityState={{ expanded: r.open }}
                  onPress={() => setOpened(o => (r.open ? o.filter(c => c !== r.code) : [...o, r.code!]))}>
                  <Text style={styles.countryName} numberOfLines={1}>{r.head}</Text>
                  <Text style={styles.count}>{r.count}</Text>
                  <MaterialIcons name={r.open ? 'expand-less' : 'expand-more'} size={22} color={colors.textTertiary} />
                </TouchableOpacity>
              ) : <Text style={styles.section}>{r.head}</Text>;
              const sel = chosen.some(b => b.pkg === r.app.pkg);
              return (
                <TouchableOpacity style={styles.app} onPress={() => flip(r.app)} accessibilityRole="checkbox" accessibilityState={{ checked: sel }}>
                  <View style={{ flex: 1, paddingVertical: spacing.xs }}>
                    <Text style={[styles.appLabel, { flex: 0 }]} numberOfLines={1}>{r.app.label}</Text>
                    {r.missing && <Text style={styles.missing}>{tr('Не установлено')}</Text>}
                  </View>
                  <MaterialIcons name={sel ? 'check-box' : 'check-box-outline-blank'} size={24} color={sel ? colors.primary : colors.textTertiary} />
                </TouchableOpacity>
              );
            }} />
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
    section: { ...T.footnote, color: colors.textSecondary, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xs },
    country: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, minHeight: 50, backgroundColor: colors.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    countryName: { ...T.headline, color: colors.text, flex: 1 },
    count: { ...T.subhead, color: colors.textSecondary },
    missing: { ...T.footnote, color: colors.textTertiary },
    none: { ...T.subhead, color: colors.textSecondary, textAlign: 'center', padding: spacing.lg },
    showAll: { alignItems: 'center', padding: spacing.lg },
    showAllText: { ...T.subhead, color: colors.primary, textAlign: 'center' },
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: spacing.lg },
    sheet: { backgroundColor: colors.card, borderRadius: radius.lg, maxHeight: '75%', overflow: 'hidden' },
    sheetTitle: { ...T.headline, color: colors.text, padding: spacing.md, textAlign: 'center' },
    unknown: { padding: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    unknownBank: { ...T.footnote, color: colors.textSecondary, marginBottom: 2 },
    unknownText: { ...T.subhead, color: colors.text },
  });
}
