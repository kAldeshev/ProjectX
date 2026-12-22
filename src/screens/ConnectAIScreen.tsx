import React, { useEffect, useMemo, useState } from 'react';
import { View, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, AppState } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import * as Clipboard from 'expo-clipboard';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { SettingsHeader } from '../components/SettingsList';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { haptic } from '../utils/haptics';
import { RootStackParamList } from '../types';
import { finishOpenRouterLogin, openRouterLoginPending, startOpenRouterLogin } from '../utils/openrouter';
import { tr } from '../i18n';

const POINTS: { icon: string; text: string }[] = [
  { icon: 'savings', text: 'Бесплатно и без карты: до 50 запросов в день.' },
  { icon: 'login', text: 'Нужен вход на сайте OpenRouter. Это сервис, который подбирает свободную бесплатную модель под каждый запрос.' },
  { icon: 'privacy-tip', text: 'Бесплатные модели могут сохранять запросы и учиться на них. Если это не подходит, выберите своего провайдера.' },
];

/** The offer of «Стандартный ИИ»: sign in to OpenRouter in the browser, then paste the code it shows. */
export function ConnectAIScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [waiting, setWaiting] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  // The app may have been closed by the system while the browser was open.
  useEffect(() => {
    const check = () => { openRouterLoginPending().then(p => { if (p) setWaiting(true); }); };
    check();
    const sub = AppState.addEventListener('change', s => { if (s === 'active') check(); });
    return () => sub.remove();
  }, []);

  const connect = async () => {
    try {
      await startOpenRouterLogin();
      setWaiting(true);
    } catch (e: any) {
      Alert.alert(tr('Не удалось открыть браузер'), String(e?.message ?? e));
    }
  };

  const finish = async (text: string) => {
    if (busy || !text.trim()) return;
    setBusy(true);
    try {
      await finishOpenRouterLogin(text);
      haptic.success();
      navigation.goBack();
      Alert.alert(tr('ИИ подключён'), tr('Теперь работают «Спросить ИИ», чек по фото и точный разбор голоса и строки.'));
    } catch (e: any) {
      Alert.alert(tr('Не удалось подключить ИИ'), String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const paste = async () => {
    const text = await Clipboard.getStringAsync().catch(() => '');
    setCode(text.trim());
    await finish(text);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Стандартный ИИ')} colors={colors} />
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <MaterialIcons name="psychology" size={56} color={colors.primary} style={{ alignSelf: 'center' }} />
        <Text style={styles.title}>{tr('Подключить бесплатный ИИ?')}</Text>
        <View style={styles.card}>
          {POINTS.map(p => (
            <View key={p.icon} style={styles.point}>
              <MaterialIcons name={p.icon as any} size={20} color={colors.primary} />
              <Text style={styles.pointText}>{tr(p.text)}</Text>
            </View>
          ))}
        </View>

        {waiting && (
          <View style={styles.card}>
            <Text style={styles.step}>{tr('После входа OpenRouter покажет код. Скопируйте его, вернитесь сюда и нажмите «Вставить код».')}</Text>
            <TextInput style={styles.input} value={code} onChangeText={setCode} placeholder={tr('Код с сайта OpenRouter')}
              placeholderTextColor={colors.textTertiary} autoCorrect={false} autoCapitalize="none"
              returnKeyType="done" onSubmitEditing={() => finish(code)} />
            <TouchableOpacity style={[styles.primary, busy && { opacity: 0.6 }]} disabled={busy}
              onPress={() => (code.trim() ? finish(code) : paste())} accessibilityRole="button">
              {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>{code.trim() ? tr('Готово') : tr('Вставить код')}</Text>}
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity style={waiting ? styles.secondary : styles.primary} onPress={connect} accessibilityRole="button">
          <Text style={waiting ? styles.secondaryText : styles.primaryText}>{waiting ? tr('Открыть OpenRouter ещё раз') : tr('Подключить')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondary} onPress={() => navigation.goBack()} accessibilityRole="button">
          <Text style={styles.secondaryText}>{tr('Не сейчас')}</Text>
        </TouchableOpacity>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    scroll: { padding: spacing.lg, gap: spacing.md },
    title: { ...T.title3, color: colors.text, textAlign: 'center' },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, gap: spacing.md },
    point: { flexDirection: 'row', gap: spacing.sm + 2, alignItems: 'flex-start' },
    pointText: { ...T.subhead, color: colors.text, flex: 1 },
    step: { ...T.subhead, color: colors.text },
    input: { backgroundColor: colors.cardAlt, borderRadius: radius.md, padding: spacing.md, color: colors.text, fontSize: fontSize.md },
    primary: { backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.md, alignItems: 'center' },
    primaryText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
    secondary: { paddingVertical: spacing.sm, alignItems: 'center' },
    secondaryText: { color: colors.primary, fontWeight: '600', fontSize: fontSize.md },
  });
}
