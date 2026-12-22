import React, { useEffect, useMemo, useState } from 'react';
import { View, TouchableOpacity, TextInput, StyleSheet, Modal, ScrollView, Platform } from 'react-native';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSettingsStore } from '../store/useSettingsStore';
import { startTour, useTourTarget } from '../components/Tour';
import { Group, Row } from '../components/SettingsList';
import { exportBackup } from '../utils/exportData';
import { createBackup, clearAllData } from '../utils/backup';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { fontSize, spacing, radius, type as T, shadow } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { RootStackParamList } from '../types';
import { APP_VERSION, checkForUpdate, installUpdate, updatesConfigured, useUpdateStore } from '../utils/updates';
import { tr, LANGUAGES, localeTag, speechTag } from '../i18n';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { userCurrencies, currencySymbol, refreshRates, rateToMain, setRateToMain, setMainCurrency, addCurrency, removeCurrency, currencyInUse } from '../utils/currency';
import { SCALE_STEPS, stepIndex } from '../theme/textScale';
import { formatAmount } from '../utils/formatters';
import { voiceLanguageName, voiceLanguageOptions } from '../data/voiceLanguages';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { useIsDesktop } from '../desktop';

const UI_SCALES = [
  { value: 0.9, label: 'Мелкий' },
  { value: 1.0, label: 'Обычный' },
  { value: 1.1, label: 'Крупный' },
  { value: 1.3, label: 'Очень крупный' },
];

/** Speech language by default: the interface language. */
/** The voice language as a speech tag: the saved choice, or the interface language. */
const voiceTag = (s: { voiceLanguage?: string; language?: string }) => {
  const v = s.voiceLanguage && s.voiceLanguage !== 'auto' ? s.voiceLanguage : (s.language ?? 'ru');
  return v.includes('-') ? v : speechTag(v);
};

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ThemeMode = 'dark' | 'light' | 'system';


export function MoreScreen() {
  const navigation = useNavigation<Nav>();
  const colors = useColors();
  const settings = useSettingsStore(s => s.settings);
  const latestUpdate = useUpdateStore(s => s.latest);
  const updateChecking = useUpdateStore(s => s.checking);
  const updateSettings = useSettingsStore(s => s.update);
  const transactions = useTransactionsStore(s => s.transactions);
  const accounts = useAccountsStore(s => s.accounts);
  const [styleModalVisible, setStyleModalVisible] = useState(false);
  const [currencyModalVisible, setCurrencyModalVisible] = useState(false);
  const [langPick, setLangPick] = useState<null | 'ui' | 'voice' | 'scale'>(null);
  // The languages the phone's speech recogniser knows (Android 13+); empty: a built-in list.
  const [voiceTags, setVoiceTags] = useState<string[]>([]);
  useEffect(() => {
    if (langPick !== 'voice' || isWeb || voiceTags.length) return;
    ExpoSpeechRecognitionModule.getSupportedLocales({})
      .then(r => setVoiceTags(Array.from(new Set([...(r.installedLocales ?? []), ...(r.locales ?? [])]))))
      .catch(() => {});
  }, [langPick]);
  const [ratesModalVisible, setRatesModalVisible] = useState(false);
  const [dataModalVisible, setDataModalVisible] = useState(false);
  const settingsRef = useTourTarget('more-settings');
  const [ratesInput, setRatesInput] = useState<Record<string, string>>({});
  const [ratesBusy, setRatesBusy] = useState(false);
  const [addRatePick, setAddRatePick] = useState(false);
  const ratesForInput = () => Object.fromEntries(
    userCurrencies().filter(c => c !== useSettingsStore.getState().settings.currency)
      .map(c => { const r = rateToMain(c); return [c, r ? String(Math.round(r * 10000) / 10000) : '']; }),
  );

  const styles = useMemo(() => makeStyles(colors), [colors]);

  const handleItemPress = (key: string) => {
    if (key === 'sync') navigation.navigate('Sync');
    else if (key === 'budgets') navigation.navigate('Budgets');
    else if (key === 'categories') navigation.navigate('Categories');
    else if (key === 'ai') navigation.navigate('AiSettings');
    else if (key === 'import') navigation.navigate('Import');
    else if (key === 'export') navigation.navigate('Export');
    else if (key === 'style') setStyleModalVisible(true);
    else if (key === 'backup') {
      Alert.alert(tr('Резервное копирование'), tr('{length} транзакций, {length2} счётов', { length: transactions.length, length2: accounts.length }), [
        { text: tr('Отмена'), style: 'cancel' },
        { text: tr('Экспорт JSON'), onPress: () => exportBackup(transactions, accounts).catch(() => {}) },
      ]);
    }
    else if (key === 'onboarding') startTour();
    else if (key === 'data') setDataModalVisible(true);
    else if (key === 'clear') confirmClear();
  };

  // Two questions before everything is deleted; a backup copy is made just before.
  const confirmClear = () => {
    const shared = new Set(accounts.filter(a => a.shared).map(a => a.id));
    const ops = transactions.filter(t => !shared.has(t.accountId) && !(t.toAccountId && shared.has(t.toAccountId))).length;
    Alert.alert(tr('Очистить все данные?'),
      tr('Будут удалены все операции ({count}), счета ({accounts}), бюджеты, свои категории и заметки — на этом устройстве и на синхронизированных.', { count: ops, accounts: accounts.length - shared.size })
        + '\n\n' + tr('Совместные счета и их операции не удаляются.'),
      [
        { text: tr('Отмена'), style: 'cancel' },
        { text: tr('Продолжить'), style: 'destructive', onPress: () => setTimeout(() => Alert.alert(tr('Удалить всё безвозвратно?'),
          tr('Перед удалением будет сохранена резервная копия — по ней данные можно вернуть в разделе «Резервные копии».'),
          [
            { text: tr('Отмена'), style: 'cancel' },
            { text: tr('Удалить всё'), style: 'destructive', onPress: async () => {
              try { await createBackup('before_restore'); } catch {
                Alert.alert(tr('Не удалось сохранить резервную копию'), tr('Данные не удалены.'));
                return;
              }
              clearAllData();
              Alert.alert(tr('Готово'), tr('Все данные удалены.'));
            } },
          ]), 50) },
      ]);
  };

  const DATA_ITEMS = [
    { key: 'backup', icon: 'backup', label: tr('Резервная копия'), desc: tr('Сохранить все операции и счета в файл JSON') },
    { key: 'export', icon: 'file-download', label: tr('Выгрузка в Excel'), desc: tr('Операции с фильтрами и дашборд факт/бюджет') },
    { key: 'import', icon: 'file-upload', label: tr('Импорт'), desc: tr('Конструктор бюджета в Excel, операции из JSON') },
    { key: 'clear', icon: 'delete-forever', label: tr('Очистить все данные'), desc: tr('Удалить операции, счета, бюджеты и свои категории') },
  ];

  // PIN, biometrics and reminders need the phone: the desktop (web) build has none of them.
  const isWeb = Platform.OS === 'web';
  // The desktop has no input buttons and no tutorial: both are about the phone screens.
  const desktop = useIsDesktop();
  const reminderLabel = settings.reminder?.enabled
    ? `${String(settings.reminder.hour).padStart(2, '0')}:${String(settings.reminder.minute).padStart(2, '0')}`
    : tr('Выкл.');

  const themeLabel = settings.theme === 'light' ? tr('Светлая') : settings.theme === 'dark' ? tr('Тёмная') : tr('Системная');
  const scaleLabel = Object.keys(settings.uiScaleSections ?? {}).length ? tr('По разделам') : tr(SCALE_STEPS[stepIndex(settings.uiScale)].label);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }} showsVerticalScrollIndicator={false}>
        <Text style={styles.largeTitle}>{tr('Настройки')}</Text>

        <Group title={tr('Учёт')} colors={colors}>
          {/* On the desktop Бюджет / Лимит is in the sidebar. */}
          {!desktop && <Row tourId="more-budgets" icon="account-balance" tint="#30D158" label={tr('Бюджет / Лимит')} onPress={() => handleItemPress('budgets')} colors={colors} />}
          <Row tourId="more-categories" icon="category" tint="#FF9F0A" label={tr('Категории')} onPress={() => handleItemPress('categories')} colors={colors} />
          {!isWeb && <Row icon="group" tint="#0A84FF" label={tr('Совместные счета')} onPress={() => navigation.navigate('SharedAccounts')} colors={colors} />}
          <Row icon="payments" tint="#34C759" label={tr('Валюта')} value={`${settings.currency} (${settings.currencySymbol})`} onPress={() => setCurrencyModalVisible(true)} colors={colors} />
          <Row
            icon="currency-exchange" tint="#5AC8FA" label={tr('Курс валют')}
            onPress={() => { setRatesInput(ratesForInput()); setRatesModalVisible(true); }}
            colors={colors}
          />
          <Row icon="toll" tint="#AC8E68" label={tr('Показывать копейки')} hint={tr('Например: {v0}', { v0: formatAmount(1234.56, settings) })}
            toggle={settings.showCents} onToggle={v => updateSettings({ showCents: v })} colors={colors} last />
        </Group>

        <View ref={settingsRef} collapsable={false}>
          <Group title={tr('Параметры')} colors={colors}>
            <Row icon="language" tint="#0A84FF" label={tr('Язык')} value={LANGUAGES.find(l => l.value === settings.language)?.label ?? 'Русский'} onPress={() => setLangPick('ui')} colors={colors} />
            {!isWeb && <Row icon="record-voice-over" tint="#FF9F0A" label={tr('Язык голосового ввода')} value={voiceLanguageName(voiceTag(settings), voiceTags)} onPress={() => setLangPick('voice')} colors={colors} />}
            {!desktop && <Row icon="edit-note" tint="#5E5CE6" label={tr('Способы заполнения операций')} onPress={() => navigation.navigate('InputMethods')} colors={colors} />}
            {Platform.OS === 'android' && <Row icon="widgets" tint="#64D2FF" label={tr('Виджеты')} onPress={() => navigation.navigate('WidgetSettings')} colors={colors} />}
            <Row icon="event" tint="#FF453A" label={tr('Начало недели')} value={settings.startOfWeek === 1 ? tr('Понедельник') : tr('Воскресенье')} onPress={() => updateSettings({ startOfWeek: settings.startOfWeek === 1 ? 0 : 1 })} colors={colors} last={desktop} />
            {/* The desktop always offers undo (Ctrl+Z). */}
            {!desktop && <Row icon="undo" tint="#FF9F0A" label={tr('Отмена изменения и удаления')} toggle={!!settings.undoEnabled} onToggle={v => updateSettings({ undoEnabled: v })} colors={colors} last={isWeb} />}
            {!isWeb && <Row icon="notifications" tint="#FF453A" label={tr('Напоминания')} value={reminderLabel} onPress={() => navigation.navigate('Reminders')} colors={colors} last />}
          </Group>

          <Group title={tr('Оформление')} colors={colors}>
            <Row tourId="more-style" icon="palette" tint="#BF5AF2" label={tr('Тема')} value={themeLabel} onPress={() => setStyleModalVisible(true)} colors={colors} />
            <Row
              icon="format-size" tint="#8E8E93" label={tr('Масштаб текста')} value={scaleLabel}
              onPress={() => navigation.navigate('TextScale')}
              colors={colors}
              last
            />
          </Group>
        </View>

        <Group title={tr('Данные')} colors={colors}>
          <Row icon="backup" tint="#30D158" label={tr('Резервные копии')}
            value={isWeb ? undefined : (settings.backup?.enabled ?? true) ? { daily: tr('Ежедневно'), weekly: tr('Еженедельно'), monthly: tr('Ежемесячно') }[settings.backup?.frequency ?? 'daily'] : tr('Выкл.')}
            onPress={() => navigation.navigate('Backup')} colors={colors} />
          <Row tourId="more-data" icon="import-export" tint="#0A84FF" label={tr('Экспорт и импорт')} onPress={() => handleItemPress('data')} colors={colors} />
          <Row tourId="more-ai" icon="psychology" tint="#64D2FF" label={tr('ИИ / API')} onPress={() => handleItemPress('ai')} colors={colors} />
          <Row tourId="more-sync" icon="sync" tint="#0A84FF" label={tr('Связь с ПК')} onPress={() => handleItemPress('sync')} colors={colors} last />
        </Group>

        <Group colors={colors}>
          {!isWeb && <Row icon="vibration" tint="#FF9F0A" label={tr('Вибрация')} toggle={settings.vibrationEnabled !== false}
            onToggle={v => updateSettings({ vibrationEnabled: v })} colors={colors} />}
          {!isWeb && <Row icon="lock" tint="#30D158" label={tr('Защита')} value={settings.lockEnabled ? tr('PIN-код') : tr('Выкл.')} onPress={() => navigation.navigate('Security')} colors={colors} />}
          {!desktop && <Row tourId="more-onboarding" icon="school" tint="#FF9F0A" label={tr('Обучение')} onPress={() => handleItemPress('onboarding')} colors={colors} />}
          <Row icon="help-outline" tint="#30B0C7" label={tr('Вопросы и ответы')} onPress={() => navigation.navigate('Faq')} colors={colors} />
          {updatesConfigured && (
            <Row icon="system-update" tint="#0A84FF" label={tr('Обновления')}
              value={updateChecking ? tr('Проверка…') : latestUpdate ? tr('Есть {version}', { version: latestUpdate.version }) : tr('Версия {APP_VERSION}', { APP_VERSION })}
              onPress={() => navigation.navigate('Updates')}
              colors={colors} />
          )}
          <Row icon="info-outline" tint="#8E8E93" label={tr('О программе')} onPress={() => navigation.navigate('About')} colors={colors} last />
        </Group>
      </ScrollView>

      <Modal visible={dataModalVisible} transparent animationType="fade" onRequestClose={() => setDataModalVisible(false)}>
        <TouchableOpacity style={styles.overlay} onPress={() => setDataModalVisible(false)} activeOpacity={1}>
          <View style={[styles.modalBox, { width: 340, maxWidth: '90%' }]} onStartShouldSetResponder={() => true}>
            <Text style={styles.modalTitle}>{tr('Экспорт и импорт')}</Text>
            {DATA_ITEMS.map(d => (
              <TouchableOpacity
                key={d.key}
                style={styles.dataRow}
                onPress={() => {
                  setDataModalVisible(false);
                  if (d.key === 'backup') {
                    Alert.alert(tr('Резервное копирование'), tr('{length} транзакций, {length2} счётов', { length: transactions.length, length2: accounts.length }), [
                      { text: tr('Отмена'), style: 'cancel' },
                      { text: tr('Экспорт JSON'), onPress: () => exportBackup(transactions, accounts).catch(() => {}) },
                    ]);
                  } else handleItemPress(d.key);
                }}
              >
                <View style={styles.dataIcon}>
                  <MaterialIcons name={d.icon as any} size={22} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.dataLabel}>{d.label}</Text>
                  <Text style={styles.dataDesc}>{d.desc}</Text>
                </View>
                <MaterialIcons name="chevron-right" size={20} color={colors.textTertiary} />
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={langPick !== null} transparent animationType="fade" onRequestClose={() => setLangPick(null)}>
        <TouchableOpacity style={styles.overlay} onPress={() => setLangPick(null)} activeOpacity={1}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>{langPick === 'voice' ? tr('Язык голосового ввода') : langPick === 'scale' ? tr('Масштаб текста') : tr('Язык')}</Text>
            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={langPick === 'voice'}>
            {(langPick === 'voice'
              ? voiceLanguageOptions(voiceTags, settings.language ?? 'ru')
              : langPick === 'scale'
                ? UI_SCALES.map(s => ({ value: String(s.value), label: tr(s.label) }))
                : LANGUAGES
            ).map(o => {
              const cur = langPick === 'voice' ? voiceTag(settings)
                : langPick === 'scale' ? String(settings.uiScale ?? 1)
                : settings.language;
              const isActive = cur === o.value;
              return (
                <TouchableOpacity key={o.value} style={[styles.themeOption, isActive && styles.themeOptionActive]}
                  onPress={() => {
                    if (langPick === 'voice') updateSettings({ voiceLanguage: o.value });
                    else if (langPick === 'scale') updateSettings({ uiScale: Number(o.value) });
                    else updateSettings({ language: o.value as any });
                    setLangPick(null);
                  }}>
                  <Text style={[styles.themeLabel, isActive && styles.themeLabelActive]}>{o.label}</Text>
                  {isActive && <MaterialIcons name="check" size={18} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
            </ScrollView>
            {langPick === 'voice' && (
              <Text style={{ fontSize: 12, color: colors.textTertiary, marginTop: 8 }}>
                {tr('Это языки распознавания речи на вашем телефоне. Без подключённого ИИ сумму, категорию и счёт приложение понимает только по-русски и по-английски.')}
              </Text>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      <CurrencyPicker visible={currencyModalVisible} title={tr('Основная валюта')} selected={settings.currency}
        onClose={() => setCurrencyModalVisible(false)}
        onPick={setMainCurrency} />

      <Modal visible={styleModalVisible} transparent animationType="fade" onRequestClose={() => setStyleModalVisible(false)}>
        <TouchableOpacity style={styles.overlay} onPress={() => setStyleModalVisible(false)} activeOpacity={1}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>{tr('Тема')}</Text>
            {(['system', 'dark', 'light'] as ThemeMode[]).map(t => {
              const labels: Record<ThemeMode, string> = { system: tr('Системная'), dark: tr('Тёмная'), light: tr('Светлая') };
              const icons: Record<ThemeMode, string> = { system: 'phone-android', dark: 'dark-mode', light: 'light-mode' };
              const isActive = settings.theme === t;
              return (
                <TouchableOpacity key={t} style={[styles.themeOption, isActive && styles.themeOptionActive]}
                  onPress={() => { updateSettings({ theme: t }); setStyleModalVisible(false); }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                    <MaterialIcons name={icons[t] as any} size={20} color={isActive ? colors.primary : colors.textSecondary} />
                    <Text style={[styles.themeLabel, isActive && styles.themeLabelActive]}>{labels[t]}</Text>
                  </View>
                  {isActive && <MaterialIcons name="check" size={18} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={ratesModalVisible} transparent animationType="fade" onRequestClose={() => setRatesModalVisible(false)}>
        <TouchableOpacity style={styles.overlay} onPress={() => setRatesModalVisible(false)} activeOpacity={1}>
          <View style={[styles.modalBox, { width: 340, maxWidth: '92%' }]} onStartShouldSetResponder={() => true}>
            <Text style={styles.modalTitle}>{tr('Курс валют')}</Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary, marginBottom: spacing.sm, textAlign: 'center' }}>
              {tr('Сколько {main} стоит одна единица валюты', { main: `${settings.currency} (${settings.currencySymbol})` })}
            </Text>
            <ScrollView style={{ maxHeight: 340 }} keyboardShouldPersistTaps="handled">
              {userCurrencies(settings).filter(c => c !== settings.currency).map(code => (
                <View key={code} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm, gap: spacing.sm }}>
                  <Text style={{ flex: 1, fontSize: fontSize.md, color: colors.text }}>1 {code} ({currencySymbol(code)}) =</Text>
                  <TextInput
                    style={{ width: 100, backgroundColor: colors.cardAlt, color: colors.text, fontSize: fontSize.md, borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 6, textAlign: 'right', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}
                    keyboardType="decimal-pad"
                    value={ratesInput[code] ?? ''}
                    placeholder="?"
                    onChangeText={v => setRatesInput(prev => ({ ...prev, [code]: v }))}
                    placeholderTextColor={colors.textTertiary}
                  />
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Удалить')} hitSlop={8}
                    onPress={() => {
                      const used = currencyInUse(code);
                      if (used && 'account' in used) {
                        Alert.alert(tr('Валюта используется'), tr('В {code} ведётся счёт «{name}». Чтобы удалить валюту, смените валюту счёта или удалите счёт.', { code, name: used.account }));
                        return;
                      }
                      removeCurrency(code);
                      setRatesInput(prev => { const next = { ...prev }; delete next[code]; return next; });
                    }}>
                    <MaterialIcons name="delete-outline" size={20} color={colors.textTertiary} />
                  </TouchableOpacity>
                </View>
              ))}
              {userCurrencies(settings).length < 2 && (
                <Text style={{ fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center', marginVertical: spacing.sm }}>
                  {tr('Других валют пока нет. Добавьте валюту кнопкой ниже.')}
                </Text>
              )}
            </ScrollView>
            <TouchableOpacity style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingVertical: spacing.sm }}
              onPress={() => setAddRatePick(true)} accessibilityRole="button">
              <MaterialIcons name="add" size={18} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: '600' }}>{tr('Добавить валюту')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingVertical: spacing.sm }}
              onPress={() => {
                setRatesBusy(true);
                refreshRates()
                  .then(() => setRatesInput(ratesForInput()))
                  .catch(() => Alert.alert(tr('Не удалось обновить курсы'), tr('Проверьте интернет и попробуйте ещё раз, или введите курс вручную.')))
                  .finally(() => setRatesBusy(false));
              }}>
              <MaterialIcons name="refresh" size={18} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: '600' }}>{ratesBusy ? tr('Обновление…') : tr('Обновить курсы из интернета')}</Text>
            </TouchableOpacity>
            {!!settings.ratesUpdatedAt && (
              <Text style={{ fontSize: 11, color: colors.textTertiary, textAlign: 'center' }}>
                {tr('Обновлено: {date}', { date: new Date(settings.ratesUpdatedAt).toLocaleString(localeTag(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}
              </Text>
            )}
            <TouchableOpacity
              style={{ marginTop: spacing.sm, backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.sm, alignItems: 'center' }}
              onPress={() => {
                for (const [k, v] of Object.entries(ratesInput)) {
                  const n = parseFloat(v.replace(',', '.'));
                  const cur = rateToMain(k);
                  if (!isNaN(n) && n > 0 && (cur === null || Math.abs(cur - n) > 1e-6)) setRateToMain(k, n);
                }
                setRatesModalVisible(false);
              }}
            >
              <Text style={{ color: colors.white, fontWeight: '700', fontSize: fontSize.md }}>{tr('Сохранить')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
        <CurrencyPicker visible={addRatePick} title={tr('Добавить валюту')} onClose={() => setAddRatePick(false)}
          onPick={code => {
            setAddRatePick(false);
            // The new row starts with the fetched rate (if any); rates typed meanwhile are kept.
            const fill = () => setRatesInput(prev => ({ ...ratesForInput(), ...prev, ...(prev[code] ? {} : { [code]: ratesForInput()[code] ?? '' }) }));
            fill();
            addCurrency(code).then(fill, fill);
          }} />
      </Modal>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    largeTitle: { ...T.largeTitle, color: colors.text, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm },
    overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center' },
    modalBox: { backgroundColor: colors.surface, borderRadius: radius.xl + 4, padding: spacing.lg, minWidth: 260, ...shadow.lg },
    modalTitle: { ...T.headline, color: colors.text, marginBottom: spacing.md, textAlign: 'center' },
    themeOption: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.md, borderRadius: radius.md, paddingHorizontal: spacing.sm },
    themeOptionActive: { backgroundColor: colors.cardAlt },
    themeLabel: { fontSize: fontSize.md, color: colors.text },
    themeLabelActive: { color: colors.primary, fontWeight: '600' },
    dataRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm + 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    dataIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryBg, alignItems: 'center', justifyContent: 'center' },
    dataLabel: { ...T.headline, color: colors.text },
    dataDesc: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
  });
}
