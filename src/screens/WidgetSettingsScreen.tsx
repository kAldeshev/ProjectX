import React from 'react';
import { ScrollView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSettingsStore } from '../store/useSettingsStore';
import { Group, Row, SettingsHeader } from '../components/SettingsList';
import { useColors } from '../theme/ThemeContext';
import { spacing } from '../theme';
import { tr } from '../i18n';

/** How input from the home-screen widgets behaves: the PIN before it, and what happens after it. */
export function WidgetSettingsScreen() {
  const colors = useColors();
  const settings = useSettingsStore(s => s.settings);
  const update = useSettingsStore(s => s.update);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Виджеты')} colors={colors} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }}>
        <Group
          title={tr('Ввод с виджета')}
          footer={(settings.widgetStay
            ? tr('После ввода открывается раздел «Операции».')
            : tr('После ввода приложение сворачивается.'))
            + (settings.lockEnabled && !settings.widgetAskPin
              ? ' ' + tr('Без PIN-кода открывается только сам ввод: чтобы перейти к остальным данным, PIN-код понадобится.') : '')}
          colors={colors}
        >
          <Row icon="lock" tint="#30D158" label={tr('Спрашивать PIN-код перед вводом')} hint={tr('Работает, если включён PIN-код в разделе «Защита»')}
            toggle={!!settings.widgetAskPin} onToggle={v => update({ widgetAskPin: v })} colors={colors} />
          <Row icon="exit-to-app" tint="#0A84FF" label={tr('Оставаться в приложении после ввода операции')}
            toggle={!!settings.widgetStay} onToggle={v => update({ widgetStay: v })} colors={colors} last />
        </Group>
      </ScrollView>
    </SafeAreaView>
  );
}
