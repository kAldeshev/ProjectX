import React, { useMemo, useState, useEffect } from 'react';
import { View, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Alert } from '../components/AppAlert';
import { QrScanner } from '../components/QrScanner';
import { useSettingsStore } from '../store/useSettingsStore';
import { useSyncStore, syncNow, pairWith, unpair, parsePairCode, isOldPairCode, isDesktopApp } from '../sync/syncClient';
import { fontSize, spacing, radius, type as T } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { tr } from '../i18n';

/** Where the Windows program is downloaded from. */
const DESKTOP_URL = 'https://github.com/kAldeshev/ProjectX/releases/download/desktop/ProjectX-Desktop-Setup.exe';

function formatWhen(ts: number | null, now: number) {
  if (!ts) return tr('ещё не было');
  const sec = Math.round((now - ts) / 1000);
  if (sec < 10) return tr('только что');
  if (sec < 60) return tr('{sec} сек назад', { sec });
  if (sec < 3600) return tr('{v0} мин назад', { v0: Math.floor(sec / 60) });
  const d = new Date(ts);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return new Date(now).toDateString() === d.toDateString()
    ? tr('сегодня в {time}', { time })
    : tr('{v0}.{v1} в {time}', { v0: d.getDate(), v1: String(d.getMonth() + 1).padStart(2, '0'), time });
}

export function SyncScreen() {
  const navigation = useNavigation();
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const theme = useSettingsStore(s => s.settings.theme);
  const { pair, status, error, lastSyncAt, activeUrl } = useSyncStore();
  const [scanning, setScanning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  const canScan = Platform.OS !== 'web';
  const connected = isDesktopApp || !!pair;

  const handleScanned = (data: string) => {
    setScanning(false);
    const info = parsePairCode(data);
    if (!info && isOldPairCode(data)) {
      Alert.alert(tr('Обновите программу на компьютере'), tr('Связь с компьютером теперь зашифрована, а на компьютере стоит старая версия. Установите новую и отсканируйте QR-код из неё.'));
      return;
    }
    if (!info) {
      Alert.alert(tr('Не тот QR-код'), tr('Откройте на компьютере «Файл → Подключить телефон» и отсканируйте код из этого окна.'));
      return;
    }
    pairWith(info).then(() => {
      const s = useSyncStore.getState();
      if (s.status === 'error') Alert.alert(tr('Не удалось синхронизировать'), s.error ?? '');
    });
  };

  const handleUnpair = () => {
    Alert.alert(tr('Отключить компьютер?'), tr('Данные на телефоне останутся. Чтобы снова синхронизироваться, отсканируйте QR-код ещё раз.'), [
      { text: tr('Отмена'), style: 'cancel' },
      { text: tr('Отключить'), style: 'destructive', onPress: unpair },
    ]);
  };

  const statusIcon = status === 'syncing' ? null
    : status === 'error' ? <MaterialIcons name="error-outline" size={22} color={colors.error} />
    : status === 'ok' ? <MaterialIcons name="check-circle" size={22} color={colors.success} />
    : <MaterialIcons name="sync" size={22} color={colors.textSecondary} />;

  const statusText = status === 'syncing' ? tr('Синхронизация…')
    : status === 'error' ? tr('Ошибка')
    : status === 'ok' ? tr('Синхронизировано')
    : tr('Ожидание');

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={theme === 'light' ? 'dark' : 'light'} />
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{tr('Синхронизация')}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {connected ? (
          <>
            <View style={styles.card}>
              <View style={styles.statusRow}>
                {status === 'syncing' ? <ActivityIndicator size="small" color={colors.primary} /> : statusIcon}
                <Text style={styles.statusText}>{statusText}</Text>
              </View>
              {status === 'error' && error ? <Text style={styles.errorText}>{error}</Text> : null}
              <Row label={tr('Последняя синхронизация')} value={formatWhen(lastSyncAt, now)} styles={styles} />
              <Row
                label={isDesktopApp ? tr('Сервер') : tr('Компьютер')}
                value={isDesktopApp ? tr('этот компьютер') : (activeUrl ?? pair?.hosts.map(h => `${h}:${pair.port}`).join(', ') ?? '')}
                styles={styles}
                last
              />
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, status === 'syncing' && styles.btnDisabled]}
              onPress={() => syncNow()}
              disabled={status === 'syncing'}
            >
              <MaterialIcons name="sync" size={20} color="#fff" />
              <Text style={styles.primaryBtnText}>{tr('Синхронизировать сейчас')}</Text>
            </TouchableOpacity>

            {isDesktopApp ? (
              <Text style={styles.note}>
                {tr('Чтобы подключить телефон, откройте в меню «Файл → Подключить телефон…» и отсканируйте QR-код')}
                {tr('в приложении на телефоне (Настройки → Синхронизация).')}
              </Text>
            ) : (
              <>
                {canScan ? (
                  <TouchableOpacity style={styles.secondaryBtn} onPress={() => setScanning(true)}>
                    <MaterialIcons name="qr-code-scanner" size={20} color={colors.text} />
                    <Text style={styles.secondaryBtnText}>{tr('Сканировать QR заново')}</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity style={styles.dangerBtn} onPress={handleUnpair}>
                  <Text style={styles.dangerBtnText}>{tr('Отключить компьютер')}</Text>
                </TouchableOpacity>
              </>
            )}

            <Text style={styles.note}>
              {tr('Синхронизация идёт по Wi-Fi, пока приложение открыто на компьютере: при запуске, при возврате')}
              {tr('в приложение, через пару секунд после изменений и раз в 30 секунд. Фото к операциям остаются')}
              {tr('на телефоне, тема и масштаб у каждого устройства свои.')}
            </Text>
          </>
        ) : (
          <>
            <View style={[styles.card, styles.introCard]}>
              <MaterialIcons name="devices" size={56} color={colors.primary} />
              <Text style={styles.introTitle}>{tr('Телефон и компьютер')}</Text>
              <Text style={styles.introText}>
                {tr('Данные синхронизируются напрямую через ваш Wi-Fi, без интернета и облака.')}
              </Text>
            </View>
            {canScan ? (
              <>
                <View style={styles.card}>
                  <Text style={styles.introText}>{tr('Ещё нет программы на компьютере? Скопируйте ссылку или отправьте её на компьютер, откройте там и скачайте установщик для Windows.')}</Text>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { marginTop: spacing.md }]}
                    onPress={() => Clipboard.setStringAsync(DESKTOP_URL).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {})}
                  >
                    <MaterialIcons name={copied ? 'check' : 'content-copy'} size={20} color="#fff" />
                    <Text style={styles.primaryBtnText}>{copied ? tr('Ссылка скопирована') : tr('Копировать ссылку')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.primaryBtn, { marginTop: spacing.sm }]} onPress={() => Share.share({ message: DESKTOP_URL }).catch(() => {})}>
                    <MaterialIcons name="share" size={20} color="#fff" />
                    <Text style={styles.primaryBtnText}>{tr('Отправить ссылку на компьютер')}</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.card}>
                  <Step n={1} text={tr('Откройте MoneyDaily на компьютере')} styles={styles} />
                  <Step n={2} text={tr('В меню выберите «Файл → Подключить телефон…»')} styles={styles} />
                  <Step n={3} text={tr('Нажмите кнопку ниже и наведите камеру на QR-код')} styles={styles} last />
                </View>
                <TouchableOpacity style={styles.primaryBtn} onPress={() => setScanning(true)}>
                  <MaterialIcons name="qr-code-scanner" size={20} color="#fff" />
                  <Text style={styles.primaryBtnText}>{tr('Сканировать QR-код')}</Text>
                </TouchableOpacity>
                <Text style={styles.note}>{tr('Телефон и компьютер должны быть подключены к одной сети Wi-Fi.')}</Text>
              </>
            ) : (
              <Text style={styles.note}>
                {tr('Синхронизация работает в приложении для компьютера. В обычном браузере она недоступна.')}
              </Text>
            )}
          </>
        )}
      </ScrollView>

      <QrScanner visible={scanning} onScanned={handleScanned} onClose={() => setScanning(false)} />
    </SafeAreaView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function Row({ label, value, last, styles }: { label: string; value: string; last?: boolean; styles: Styles }) {
  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

function Step({ n, text, last, styles }: { n: number; text: string; last?: boolean; styles: Styles }) {
  return (
    <View style={[styles.step, last && styles.rowLast]}>
      <View style={styles.stepNum}><Text style={styles.stepNumText}>{n}</Text></View>
      <Text style={styles.stepText}>{text}</Text>
    </View>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
    backBtn: { padding: spacing.xs },
    title: { ...T.title2, color: colors.text },
    content: { padding: spacing.lg, paddingTop: 0, gap: spacing.md, maxWidth: 640, width: '100%', alignSelf: 'center' },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
    introCard: { alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.sm },
    introTitle: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
    introText: { fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center', lineHeight: 20 },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.sm },
    statusText: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
    errorText: { fontSize: fontSize.sm, color: colors.error, lineHeight: 19, paddingBottom: spacing.sm },
    row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    rowLast: {},
    rowLabel: { fontSize: fontSize.sm, color: colors.textSecondary },
    rowValue: { fontSize: fontSize.sm, color: colors.text, flexShrink: 1, textAlign: 'right' },
    step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
    stepNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.primaryBg, alignItems: 'center', justifyContent: 'center' },
    stepNumText: { fontSize: fontSize.sm, fontWeight: '700', color: colors.primary },
    stepText: { flex: 1, fontSize: fontSize.md, color: colors.text },
    primaryBtn: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.md },
    primaryBtnText: { fontSize: fontSize.md, fontWeight: '700', color: '#fff' },
    btnDisabled: { opacity: 0.5 },
    secondaryBtn: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderRadius: radius.round, paddingVertical: spacing.md },
    secondaryBtnText: { fontSize: fontSize.md, fontWeight: '600', color: colors.text },
    dangerBtn: { alignItems: 'center', paddingVertical: spacing.sm },
    dangerBtnText: { fontSize: fontSize.md, color: colors.error },
    note: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20, textAlign: 'center', paddingHorizontal: spacing.sm },
  });
}
