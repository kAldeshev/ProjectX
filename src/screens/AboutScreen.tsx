import React, { useMemo } from 'react';
import { View, ScrollView, StyleSheet, Platform } from 'react-native';
import { Text } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { MaterialIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SettingsHeader, Group, Row } from '../components/SettingsList';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, type as T } from '../theme';
import { tr } from '../i18n';
import { Alert } from '../components/AppAlert';
import { RootStackParamList } from '../types';
import { APP_VERSION } from '../utils/updates';
import { useUsage, setUsageEnabled } from '../utils/usage';
import { SUPPORT_EMAIL, shareApp, rateApp, openPrivacy, writeSupport, reportTranslation } from '../utils/about';

export function AboutScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const usageOn = useUsage(s => !!s.enabled);
  const installId = useUsage(s => s.id);

  const copyId = () => {
    if (!installId) return;
    Clipboard.setStringAsync(installId).catch(() => {});
    Alert.alert(tr('Номер установки скопирован'), tr('Чтобы удалить уже отправленную статистику, отправьте этот номер на почту поддержки.'));
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('О программе')} colors={colors} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }} showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <View style={[styles.logo, { backgroundColor: colors.primary }]}>
            <MaterialIcons name="account-balance-wallet" size={36} color="#fff" />
          </View>
          <Text style={styles.name}>MoneyControl</Text>
          <Text style={styles.version}>{tr('Версия {APP_VERSION}', { APP_VERSION })}</Text>
        </View>

        <Group colors={colors}>
          <Row icon="mail-outline" tint="#0A84FF" label={tr('Почта поддержки')} value={SUPPORT_EMAIL} onPress={writeSupport} colors={colors} />
          <Row icon="share" tint="#30D158" label={tr('Поделиться приложением')} onPress={shareApp} colors={colors} />
          <Row icon="translate" tint="#FF9F0A" label={tr('Неправильный перевод')} onPress={reportTranslation} colors={colors} />
          <Row icon="star-outline" tint="#FFCC00" label={tr('Оценить приложение')} onPress={rateApp} colors={colors} last />
        </Group>

        <Group colors={colors}>
          <Row icon="privacy-tip" tint="#30B0C7" label={tr('Политика конфиденциальности')} onPress={openPrivacy} colors={colors} />
          <Row icon="code" tint="#8E8E93" label={tr('Лицензии открытого кода')} onPress={() => navigation.navigate('Licenses')} colors={colors} last />
        </Group>

        <Group footer={tr('Только сколько раз используются функции — без сумм, текстов и данных о вас.')} colors={colors}>
          <Row icon="insights" tint="#5E5CE6" label={tr('Анонимная статистика')} toggle={usageOn} onToggle={setUsageEnabled} colors={colors} last={!usageOn || !installId} />
          {usageOn && installId ? (
            <Row icon="tag" tint="#8E8E93" label={tr('Номер установки')} value={installId.slice(0, 8) + '…'} onPress={copyId} colors={colors} last />
          ) : null}
        </Group>
        {Platform.OS === 'web' ? null : <View style={{ height: spacing.md }} />}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: ColorPalette) => StyleSheet.create({
  head: { alignItems: 'center', paddingTop: spacing.lg, gap: 4 },
  logo: { width: 72, height: 72, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  name: { ...T.headline, fontSize: 20, color: colors.text },
  version: { ...T.footnote, color: colors.textSecondary },
});
