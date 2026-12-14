import React, { useState } from 'react';
import { View, TouchableOpacity, StyleSheet, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { Text } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { fontSize, spacing, radius } from '../theme';
import { tr, LANGUAGES } from '../i18n';
import { useSettingsStore } from '../store/useSettingsStore';
import { setMainCurrency, currencySymbol, currencyName } from '../utils/currency';
import { CurrencyPicker } from '../components/CurrencyPicker';
import { connectDrive, driveErrorText, driveSupported } from '../utils/gdrive';
import { DEFAULT_REMINDER, applyReminders, requestReminderPermission } from '../utils/reminders';
import { Alert } from '../components/AppAlert';
import { DEFAULT_BACKUP } from '../utils/backup';
import { useIsDesktop } from '../desktop';
import { askUsageAfterOnboarding } from '../utils/usage';

export const ONBOARDING_KEY = '@onboarding_v1';

const FEATURES = [
  { icon: 'receipt-long', color: '#4A9CF5', title: 'Операции', desc: 'Доходы, расходы и переводы — формой, голосом или по шагам' },
  { icon: 'bar-chart', color: '#32D74B', title: 'Аналитика', desc: 'Куда уходят деньги: категории и динамика' },
  { icon: 'account-balance-wallet', color: '#FF9F0A', title: 'Счета', desc: 'Счета, долги и операции по каждому счёту' },
  { icon: 'settings', color: '#BF5AF2', title: 'Настройки', desc: 'Бюджеты, категории, Excel, связь с ПК' },
];

const POPULAR = ['KZT', 'RUB', 'USD', 'EUR', 'UZS', 'KGS', 'CNY'];
type Step = 'lang' | 'currency' | 'google' | 'welcome';
const STEPS: Step[] = driveSupported ? ['lang', 'currency', 'google', 'welcome'] : ['lang', 'currency', 'welcome'];
// Changing the language redraws the whole app; the step survives that here.
let savedStep = 0;

/** First launch: language, main currency, a Google account for backups (optional), then a welcome
 *  page and (if the user wants) the interactive tour over the real screens. */
export function OnboardingScreen({ onFinish }: { onFinish: (startTour: boolean) => void }) {
  const desktop = useIsDesktop();
  const colors = useColors();
  const styles = makeStyles(colors);
  const settings = useSettingsStore(s => s.settings);
  const update = useSettingsStore(s => s.update);
  const [stepIdx, setStepIdx] = useState(savedStep);
  const [pickCurrency, setPickCurrency] = useState(false);
  const [busy, setBusy] = useState(false);
  const step = STEPS[stepIdx];
  const next = () => { savedStep = stepIdx + 1; setStepIdx(stepIdx + 1); };
  const back = () => { savedStep = stepIdx - 1; setStepIdx(stepIdx - 1); };

  const finish = async (tour: boolean) => {
    askUsageAfterOnboarding();
    await AsyncStorage.setItem(ONBOARDING_KEY, 'done');
    savedStep = 0;
    // Daily reminder at 21:00 is on from the start; it can be changed in Settings → Reminders.
    if (Platform.OS !== 'web' && !useSettingsStore.getState().settings.reminder) {
      const reminder = { ...DEFAULT_REMINDER, enabled: true };
      update({ reminder });
      requestReminderPermission().then(ok => { if (ok) applyReminders(reminder).catch(() => {}); }).catch(() => {});
    }
    onFinish(tour);
  };

  const linkGoogle = async () => {
    setBusy(true);
    try {
      const email = await connectDrive();
      if (email) {
        update({ backup: { ...(useSettingsStore.getState().settings.backup ?? DEFAULT_BACKUP), drive: { email } } });
        next();
      }
    } catch (e) {
      Alert.alert(tr('Google Диск'), driveErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const dots = (
    <View style={styles.dots}>
      {STEPS.map((_, i) => <View key={i} style={[styles.dot, { backgroundColor: i === stepIdx ? colors.primary : colors.border }]} />)}
    </View>
  );

  if (step === 'lang') return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <MaterialIcons name="language" size={56} color={colors.primary} />
        <Text style={styles.title}>{tr('Язык')}</Text>
        <View style={styles.list}>
          {LANGUAGES.map(l => {
            const active = settings.language === l.value;
            return (
              <TouchableOpacity key={l.value} style={[styles.option, active && { borderColor: colors.primary }]} onPress={() => update({ language: l.value })}>
                <Text style={styles.optionText}>{l.label}</Text>
                {active && <MaterialIcons name="check-circle" size={22} color={colors.primary} />}
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
      <View style={styles.buttons}>
        {dots}
        <TouchableOpacity style={styles.primary} onPress={next}><Text style={styles.primaryText}>{tr('Далее')}</Text></TouchableOpacity>
      </View>
    </SafeAreaView>
  );

  if (step === 'currency') return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <MaterialIcons name="payments" size={56} color={colors.primary} />
        <Text style={styles.title}>{tr('Основная валюта')}</Text>
        <Text style={styles.desc}>{tr('В ней считаются общий баланс и аналитика. Другие валюты можно добавить позже кнопкой «+».')}</Text>
        <View style={styles.list}>
          {[...new Set([...POPULAR, settings.currency])].map(code => {
            const active = settings.currency === code;
            return (
              <TouchableOpacity key={code} style={[styles.option, active && { borderColor: colors.primary }]} onPress={() => setMainCurrency(code)}>
                <Text style={styles.optionText}>{currencySymbol(code)}  {currencyName(code)} ({code})</Text>
                {active && <MaterialIcons name="check-circle" size={22} color={colors.primary} />}
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity style={styles.option} onPress={() => setPickCurrency(true)}>
            <Text style={[styles.optionText, { color: colors.primary }]}>{tr('Другая валюта…')}</Text>
            <MaterialIcons name="search" size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>
        <CurrencyPicker visible={pickCurrency} title={tr('Основная валюта')} selected={settings.currency} onPick={setMainCurrency} onClose={() => setPickCurrency(false)} />
      </ScrollView>
      <View style={styles.buttons}>
        {dots}
        <TouchableOpacity style={styles.primary} onPress={next}><Text style={styles.primaryText}>{tr('Далее')}</Text></TouchableOpacity>
        <TouchableOpacity style={styles.secondary} onPress={back}><Text style={styles.secondaryText}>{tr('Назад')}</Text></TouchableOpacity>
      </View>
    </SafeAreaView>
  );

  if (step === 'google') return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <MaterialIcons name="cloud-upload" size={56} color={colors.primary} />
        <Text style={styles.title}>{tr('Google аккаунт')}</Text>
        <Text style={styles.desc}>{tr('Необязательно. Подключите аккаунт Google, и резервные копии будут сами сохраняться на ваш Google Диск — данные не потеряются вместе с телефоном. Это можно сделать и позже в «Настройки → Резервные копии».')}</Text>
        {!!settings.backup?.drive?.email && (
          <Text style={[styles.desc, { color: colors.income }]}>{tr('Подключено: {email}', { email: settings.backup.drive.email })}</Text>
        )}
      </ScrollView>
      <View style={styles.buttons}>
        {dots}
        <TouchableOpacity style={styles.primary} onPress={linkGoogle} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <MaterialIcons name="account-circle" size={20} color="#fff" />}
          <Text style={styles.primaryText}>{tr('Выбрать аккаунт Google')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondary} onPress={next}><Text style={styles.secondaryText}>{tr('Пропустить')}</Text></TouchableOpacity>
        <TouchableOpacity style={styles.secondary} onPress={back}><Text style={styles.secondaryText}>{tr('Назад')}</Text></TouchableOpacity>
      </View>
    </SafeAreaView>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.logo}>
          <MaterialIcons name="account-balance-wallet" size={64} color="#fff" />
        </View>
        <Text style={styles.title}>{tr('Добро пожаловать в MoneyControl')}</Text>
        <Text style={styles.desc}>{tr('Ваш личный финансовый помощник. Вот что здесь есть:')}</Text>
        <View style={styles.list}>
          {FEATURES.map(f => (
            <View key={f.title} style={styles.feature}>
              <View style={[styles.featureIcon, { backgroundColor: `${f.color}22` }]}>
                <MaterialIcons name={f.icon as any} size={24} color={f.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.featureTitle}>{tr(f.title)}</Text>
                <Text style={styles.featureDesc}>{tr(f.desc)}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={styles.buttons}>
        {dots}
        {desktop ? (
          // The tutorial walks through the phone screens: the desktop just starts.
          <TouchableOpacity style={styles.primary} onPress={() => finish(false)}>
            <Text style={styles.primaryText}>{tr('Начать')}</Text>
          </TouchableOpacity>
        ) : (
          <>
            <TouchableOpacity style={styles.primary} onPress={() => finish(true)}>
              <MaterialIcons name="touch-app" size={20} color="#fff" />
              <Text style={styles.primaryText}>{tr('Пройти обучение')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => finish(false)}>
              <Text style={styles.secondaryText}>{tr('Пропустить')}</Text>
            </TouchableOpacity>
          </>
        )}
        <TouchableOpacity style={styles.secondary} onPress={back}>
          <Text style={styles.secondaryText}>{tr('Назад')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl, gap: spacing.md },
    logo: {
      width: 120, height: 120, borderRadius: 32, backgroundColor: '#2F72C4',
      alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md,
    },
    title: { fontSize: fontSize.h2, fontWeight: '700', color: colors.text, textAlign: 'center' },
    desc: { fontSize: fontSize.md, color: colors.textSecondary, textAlign: 'center' },
    list: { alignSelf: 'stretch', maxWidth: 460, width: '100%', marginTop: spacing.md, gap: spacing.sm, alignItems: 'stretch' },
    feature: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
    featureIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    featureTitle: { fontSize: fontSize.md, fontWeight: '700', color: colors.text },
    featureDesc: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
    option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: 14, borderWidth: 2, borderColor: 'transparent' },
    optionText: { fontSize: fontSize.md, color: colors.text, flexShrink: 1 },
    dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginBottom: spacing.xs },
    dot: { width: 8, height: 8, borderRadius: 4 },
    buttons: { padding: spacing.lg, gap: spacing.sm, width: '100%', maxWidth: 460, alignSelf: 'center' },
    primary: {
      flexDirection: 'row', gap: spacing.sm, justifyContent: 'center', alignItems: 'center',
      backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.md,
    },
    primaryText: { color: '#fff', fontWeight: '700', fontSize: fontSize.md },
    secondary: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
    secondaryText: { color: colors.textSecondary, fontSize: fontSize.md },
  });
}
