import React from 'react';
import { View, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Text } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { fontSize, spacing, radius } from '../theme';
import { tr } from '../i18n';

export const ONBOARDING_KEY = '@onboarding_v1';

const FEATURES = [
  { icon: 'receipt-long', color: '#4A9CF5', title: 'Операции', desc: 'Доходы, расходы и переводы — формой, голосом или по шагам' },
  { icon: 'bar-chart', color: '#32D74B', title: 'Аналитика', desc: 'Куда уходят деньги: категории и динамика' },
  { icon: 'account-balance-wallet', color: '#FF9F0A', title: 'Счета', desc: 'Счета, долги и операции по каждому счёту' },
  { icon: 'settings', color: '#BF5AF2', title: 'Настройки', desc: 'Бюджеты, категории, Excel, связь с ПК' },
];

/** First launch: a welcome page, then (if the user wants) the interactive tour over the real screens. */
export function OnboardingScreen({ onFinish }: { onFinish: (startTour: boolean) => void }) {
  const colors = useColors();
  const styles = makeStyles(colors);
  const finish = async (tour: boolean) => {
    await AsyncStorage.setItem(ONBOARDING_KEY, 'done');
    onFinish(tour);
  };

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
        <TouchableOpacity style={styles.primary} onPress={() => finish(true)}>
          <MaterialIcons name="touch-app" size={20} color="#fff" />
          <Text style={styles.primaryText}>{tr('Пройти обучение')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondary} onPress={() => finish(false)}>
          <Text style={styles.secondaryText}>{tr('Пропустить')}</Text>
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
      width: 120, height: 120, borderRadius: 32, backgroundColor: '#E8534A',
      alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md,
    },
    title: { fontSize: fontSize.h2, fontWeight: '700', color: colors.text, textAlign: 'center' },
    desc: { fontSize: fontSize.md, color: colors.textSecondary, textAlign: 'center' },
    list: { alignSelf: 'stretch', maxWidth: 460, width: '100%', marginTop: spacing.md, gap: spacing.sm, alignItems: 'stretch' },
    feature: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
    featureIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    featureTitle: { fontSize: fontSize.md, fontWeight: '700', color: colors.text },
    featureDesc: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
    buttons: { padding: spacing.lg, gap: spacing.sm, width: '100%', maxWidth: 460, alignSelf: 'center' },
    primary: {
      flexDirection: 'row', gap: spacing.sm, justifyContent: 'center', alignItems: 'center',
      backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.md,
    },
    primaryText: { color: '#fff', fontWeight: '700', fontSize: fontSize.md },
    secondary: { alignItems: 'center', paddingVertical: spacing.sm },
    secondaryText: { color: colors.textSecondary, fontSize: fontSize.md },
  });
}
