import React, { useMemo, useState } from 'react';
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
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { fontSize, spacing, radius, type as T, shadow } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { RootStackParamList } from '../types';
import { APP_VERSION, checkForUpdate, installUpdate, updatesConfigured, useUpdateStore } from '../utils/updates';
import { tr, LANGUAGES } from '../i18n';
import { SCALE_STEPS, stepIndex } from '../theme/textScale';

const UI_SCALES = [
  { value: 0.9, label: 'Мелкий' },
  { value: 1.0, label: 'Обычный' },
  { value: 1.1, label: 'Крупный' },
  { value: 1.3, label: 'Очень крупный' },
];
const VOICE_LANG_LABEL = { ru: 'Русский', en: 'Английский', auto: 'Автоматически (рус + англ)' } as const;

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ThemeMode = 'dark' | 'light' | 'system';

const CURRENCIES = [
  { code: 'KZT', symbol: '₸', label: 'Казахстанский тенге' },
  { code: 'USD', symbol: '$', label: 'Доллар США' },
  { code: 'EUR', symbol: '€', label: 'Евро' },
  { code: 'RUB', symbol: '₽', label: 'Российский рубль' },
  { code: 'GBP', symbol: '£', label: 'Фунт стерлингов' },
];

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
  const [ratesModalVisible, setRatesModalVisible] = useState(false);
  const [dataModalVisible, setDataModalVisible] = useState(false);
  const settingsRef = useTourTarget('more-settings');
  const [ratesInput, setRatesInput] = useState<Record<string, string>>({});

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
  };

  const DATA_ITEMS = [
    { key: 'backup', icon: 'backup', label: tr('Резервная копия'), desc: tr('Сохранить все операции и счета в файл JSON') },
    { key: 'export', icon: 'file-download', label: tr('Выгрузка в Excel'), desc: tr('Операции с фильтрами и дашборд факт/бюджет') },
    { key: 'import', icon: 'file-upload', label: tr('Импорт'), desc: tr('Бюджет из Excel-шаблона, операции из JSON') },
  ];

  // PIN, biometrics and reminders need the phone: the desktop (web) build has none of them.
  const isWeb = Platform.OS === 'web';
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

        <Group colors={colors}>
          <Row tourId="more-sync" icon="sync" tint="#0A84FF" label={tr('Связь с ПК')} onPress={() => handleItemPress('sync')} colors={colors} last />
        </Group>

        <Group title={tr('Учёт')} colors={colors}>
          <Row tourId="more-budgets" icon="account-balance" tint="#30D158" label={tr('Бюджеты')} onPress={() => handleItemPress('budgets')} colors={colors} />
          <Row tourId="more-categories" icon="category" tint="#FF9F0A" label={tr('Категории')} onPress={() => handleItemPress('categories')} colors={colors} last={isWeb} />
          {!isWeb && <Row icon="group" tint="#0A84FF" label={tr('Совместные счета')} onPress={() => navigation.navigate('SharedAccounts')} colors={colors} last />}
        </Group>

        <View ref={settingsRef} collapsable={false}>
          <Group title={tr('Параметры')} colors={colors}>
            <Row icon="language" tint="#0A84FF" label={tr('Язык')} value={settings.language === 'en' ? 'English' : 'Русский'} onPress={() => setLangPick('ui')} colors={colors} />
            {!isWeb && <Row icon="record-voice-over" tint="#FF9F0A" label={tr('Язык голосового ввода')} value={tr(VOICE_LANG_LABEL[settings.voiceLanguage ?? (settings.language === 'en' ? 'en' : 'ru')])} onPress={() => setLangPick('voice')} colors={colors} />}
            <Row icon="payments" tint="#34C759" label={tr('Валюта')} value={`${settings.currency} (${settings.currencySymbol})`} onPress={() => setCurrencyModalVisible(true)} colors={colors} />
            <Row
              icon="currency-exchange" tint="#5AC8FA" label={tr('Курс валют')}
              onPress={() => {
                const cur = settings.exchangeRates ?? { USD: 465, EUR: 510, RUB: 5.1, GEL: 170 };
                setRatesInput(Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, String(v)])));
                setRatesModalVisible(true);
              }}
              colors={colors}
            />
            <Row icon="event" tint="#FF453A" label={tr('Начало недели')} value={settings.startOfWeek === 1 ? tr('Понедельник') : tr('Воскресенье')} onPress={() => updateSettings({ startOfWeek: settings.startOfWeek === 1 ? 0 : 1 })} colors={colors} />
            <Row icon="toll" tint="#AC8E68" label={tr('Показывать копейки')} toggle={settings.showCents} onToggle={v => updateSettings({ showCents: v })} colors={colors} />
            <Row icon="undo" tint="#FF9F0A" label={tr('Отмена изменения и удаления')} toggle={!!settings.undoEnabled} onToggle={v => updateSettings({ undoEnabled: v })} colors={colors} last />
          </Group>

          <Group colors={colors}>
            <Row icon="edit-note" tint="#5E5CE6" label={tr('Способы заполнения операций')} onPress={() => navigation.navigate('InputMethods')} colors={colors} last={isWeb} />
            {!isWeb && <Row icon="notifications" tint="#FF453A" label={tr('Напоминания')} value={reminderLabel} onPress={() => navigation.navigate('Reminders')} colors={colors} />}
            {!isWeb && <Row icon="lock" tint="#30D158" label={tr('Защита')} value={settings.lockEnabled ? tr('PIN-код') : tr('Выкл.')} onPress={() => navigation.navigate('Security')} colors={colors} last />}
          </Group>

          <Group title={tr('Оформление')} colors={colors}>
            <Row tourId="more-style" icon="palette" tint="#BF5AF2" label={tr('Тема')} value={themeLabel} onPress={() => setStyleModalVisible(true)} colors={colors} />
            <Row
              icon="format-size" tint="#8E8E93" label={tr('Масштаб текста')} value={scaleLabel}
              onPress={() => navigation.navigate('TextScale')}
              colors={colors} last
            />
          </Group>
        </View>

        <Group title={tr('Данные')} colors={colors}>
          <Row icon="backup" tint="#30D158" label={tr('Резервные копии')}
            value={isWeb ? undefined : (settings.backup?.enabled ?? true) ? { daily: tr('Ежедневно'), weekly: tr('Еженедельно'), monthly: tr('Ежемесячно') }[settings.backup?.frequency ?? 'daily'] : tr('Выкл.')}
            onPress={() => navigation.navigate('Backup')} colors={colors} />
          <Row tourId="more-data" icon="import-export" tint="#0A84FF" label={tr('Экспорт и импорт')} onPress={() => handleItemPress('data')} colors={colors} />
          <Row icon="auto-awesome" tint="#BF5AF2" label={tr('Спросить ИИ о финансах')} onPress={() => navigation.navigate('AskAI')} colors={colors} />
          <Row tourId="more-ai" icon="psychology" tint="#64D2FF" label={tr('ИИ / API')} onPress={() => handleItemPress('ai')} colors={colors} last />
        </Group>

        <Group colors={colors}>
          <Row tourId="more-onboarding" icon="school" tint="#FF9F0A" label={tr('Обучение')} onPress={() => handleItemPress('onboarding')} colors={colors} />
          <Row icon="help-outline" tint="#30B0C7" label={tr('Вопросы и ответы')} onPress={() => navigation.navigate('Faq')} colors={colors} last={!updatesConfigured} />
          {updatesConfigured && (
            <Row icon="system-update" tint="#0A84FF" label={tr('Обновления')}
              value={updateChecking ? tr('Проверка…') : latestUpdate ? tr('Есть {version}', { version: latestUpdate.version }) : tr('Версия {APP_VERSION}', { APP_VERSION })}
              onPress={async () => {
                const latest = await checkForUpdate(true);
                const err = useUpdateStore.getState().error;
                if (latest) {
                  Alert.alert(tr('Версия {version}', { version: latest.version }), latest.notes || tr('Исправления и улучшения.'), [
                    { text: tr('Позже'), style: 'cancel' },
                    { text: tr('Обновить'), onPress: () => installUpdate(latest) },
                  ]);
                } else {
                  Alert.alert(err ? tr('Не удалось проверить') : tr('Обновлений нет'), err ?? tr('У вас последняя версия {APP_VERSION}.', { APP_VERSION }));
                }
              }}
              colors={colors} last />
          )}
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
            {(langPick === 'voice'
              ? (['ru', 'en', 'auto'] as const).map(v => ({ value: v as string, label: tr(VOICE_LANG_LABEL[v]) }))
              : langPick === 'scale'
                ? UI_SCALES.map(s => ({ value: String(s.value), label: tr(s.label) }))
                : LANGUAGES
            ).map(o => {
              const cur = langPick === 'voice' ? (settings.voiceLanguage ?? (settings.language === 'en' ? 'en' : 'ru'))
                : langPick === 'scale' ? String(settings.uiScale ?? 1)
                : (settings.language === 'en' ? 'en' : 'ru');
              const isActive = cur === o.value;
              return (
                <TouchableOpacity key={o.value} style={[styles.themeOption, isActive && styles.themeOptionActive]}
                  onPress={() => {
                    if (langPick === 'voice') updateSettings({ voiceLanguage: o.value as 'ru' | 'en' | 'auto' });
                    else if (langPick === 'scale') updateSettings({ uiScale: Number(o.value) });
                    else updateSettings({ language: o.value as any });
                    setLangPick(null);
                  }}>
                  <Text style={[styles.themeLabel, isActive && styles.themeLabelActive]}>{o.label}</Text>
                  {isActive && <MaterialIcons name="check" size={18} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
            {langPick === 'voice' && (
              <Text style={{ fontSize: 12, color: colors.textTertiary, marginTop: 8 }}>
                {tr('«Автоматически»: можно говорить по-русски, по-английски или смешивать. Нужны оба языка в распознавании речи Google на телефоне (Android 14+).')}
              </Text>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={currencyModalVisible} transparent animationType="fade" onRequestClose={() => setCurrencyModalVisible(false)}>
        <TouchableOpacity style={styles.overlay} onPress={() => setCurrencyModalVisible(false)} activeOpacity={1}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>{tr('Валюта')}</Text>
            {CURRENCIES.map(c => {
              const isActive = settings.currency === c.code;
              return (
                <TouchableOpacity key={c.code} style={[styles.themeOption, isActive && styles.themeOptionActive]}
                  onPress={() => {
                    // Accounts kept in the old main currency (their operations carry no currency mark) move with it.
                    const old = settings.currency;
                    if (old !== c.code) {
                      const accStore = useAccountsStore.getState();
                      accStore.accounts.filter(a => !a.currency || a.currency === old).forEach(a => accStore.update(a.id, { currency: c.code }));
                    }
                    updateSettings({ currency: c.code, currencySymbol: c.symbol }); setCurrencyModalVisible(false);
                  }}>
                  <Text style={[styles.themeLabel, isActive && styles.themeLabelActive]}>{c.symbol} {tr(c.label)}</Text>
                  {isActive && <MaterialIcons name="check" size={18} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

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
          <View style={styles.modalBox} onStartShouldSetResponder={() => true}>
            <Text style={styles.modalTitle}>{tr('Курс валют (к тенге, ₸)')}</Text>
            {[
              { code: 'USD', label: '1 USD = ? ₸' },
              { code: 'EUR', label: '1 EUR = ? ₸' },
              { code: 'RUB', label: '1 RUB = ? ₸' },
              { code: 'GEL', label: '1 GEL = ? ₸' },
            ].map(({ code, label }) => (
              <View key={code} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm, gap: spacing.sm }}>
                <Text style={{ flex: 1, fontSize: fontSize.md, color: colors.text }}>{label}</Text>
                <TextInput
                  style={{ width: 90, backgroundColor: colors.cardAlt, color: colors.text, fontSize: fontSize.md, borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: 6, textAlign: 'right', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}
                  keyboardType="decimal-pad"
                  value={ratesInput[code] ?? ''}
                  onChangeText={v => setRatesInput(prev => ({ ...prev, [code]: v }))}
                  placeholderTextColor={colors.textTertiary}
                />
              </View>
            ))}
            <TouchableOpacity
              style={{ marginTop: spacing.sm, backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.sm, alignItems: 'center' }}
              onPress={() => {
                const parsed: Record<string, number> = {};
                for (const [k, v] of Object.entries(ratesInput)) {
                  const n = parseFloat(v.replace(',', '.'));
                  if (!isNaN(n) && n > 0) parsed[k] = n;
                }
                updateSettings({ exchangeRates: { ...(settings.exchangeRates ?? {}), ...parsed } });
                setRatesModalVisible(false);
              }}
            >
              <Text style={{ color: colors.white, fontWeight: '700', fontSize: fontSize.md }}>{tr('Сохранить')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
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
