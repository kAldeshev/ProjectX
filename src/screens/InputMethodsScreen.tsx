import React from 'react';
import { ScrollView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSettingsStore } from '../store/useSettingsStore';
import { useCategoryMemoryStore } from '../store/useCategoryMemoryStore';
import { Group, Row, SettingsHeader } from '../components/SettingsList';
import { Alert } from '../components/AppAlert';
import { useColors } from '../theme/ThemeContext';
import { spacing } from '../theme';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { tr } from '../i18n';
import { RootStackParamList } from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * Every way of recording an operation in one place, each of which can be switched off so
 * the Операции screen shows only what the user actually uses. The «+» form is always there.
 */
export function InputMethodsScreen() {
  const colors = useColors();
  const navigation = useNavigation<Nav>();
  const settings = useSettingsStore(s => s.settings);
  const update = useSettingsStore(s => s.update);
  const learnedCount = useCategoryMemoryStore(s => Object.keys(s.memory).length);
  const hasAi = !!(settings.aiApiKey && settings.aiProvider && settings.aiModel);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Способы заполнения')} colors={colors} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }} showsVerticalScrollIndicator={false}>
        <Group
          title={tr('Кнопки на экране «Операции»')}
          footer={tr('Выключенные способы исчезают с экрана «Операции». Обычная форма «+» есть всегда.')}
          colors={colors}
        >
          <Row icon="add" tint="#0A84FF" label={tr('Обычная форма «+»')} hint={tr('Все поля операции на одном экране')} locked toggle colors={colors} />
          <Row
            icon="mic" tint="#FF375F" label={tr('Голосовой ввод')}
            hint={tr('Скажите, например: «кофе 1500 с карты»')}
            toggle={settings.voiceInputEnabled !== false} onToggle={v => update({ voiceInputEnabled: v })} colors={colors}
          />
          <Row
            icon="receipt-long" tint="#FF9F0A" label={tr('Чек по фото')} hint={hasAi ? tr('ИИ разложит покупки по категориям') : tr('Нужен подключённый ИИ')}
            toggle={settings.receiptInputEnabled !== false} onToggle={v => update({ receiptInputEnabled: v })} colors={colors}
          />
          <Row
            icon="short-text" tint="#30B0C7" label={tr('Ввод одной строкой')} hint={tr('Напишите «кофе 1500 каспи» — поля заполнятся сами')}
            toggle={settings.lineInputEnabled !== false} onToggle={v => update({ lineInputEnabled: v })} colors={colors}
          />
          <Row
            icon="touch-app" tint="#5E5CE6" label={tr('Пошаговый ввод')} hint={tr('Сумма, категория и счёт по одному шагу')}
            toggle={settings.stepInputEnabled !== false} onToggle={v => update({ stepInputEnabled: v })} colors={colors}
          />
          <Row
            icon="star" tint="#FFCC02" label={tr('Избранное')} hint={tr('Готовые операции в одно касание')}
            toggle={settings.favoritesEnabled !== false} onToggle={v => update({ favoritesEnabled: v })} colors={colors} last
          />
        </Group>

        <Group
          title={tr('Помощники')}
          footer={tr('Приложение запоминает, какую категорию вы выбираете для слов из заметки, и в следующий раз подставляет её само. Сейчас запомнено: {learnedCount}. Данные хранятся только на этом устройстве.', { learnedCount })}
          colors={colors}
        >
          <Row
            icon="psychology" tint="#64D2FF" label={tr('ИИ для голосового ввода')} value={hasAi ? tr('Вкл.') : tr('Нет ключа')}
            onPress={() => navigation.navigate('AiSettings')} colors={colors}
          />
          <Row
            icon="auto-fix-high" tint="#8E8E93" label={tr('Забыть выученные категории')}
            onPress={() => Alert.alert(tr('Забыть выученные категории?'), tr('Подсказки категорий снова будут только по встроенным правилам.'), [
              { text: tr('Отмена'), style: 'cancel' },
              { text: tr('Забыть'), style: 'destructive', onPress: () => useCategoryMemoryStore.getState().clear() },
            ])}
            colors={colors} last
          />
        </Group>
      </ScrollView>
    </SafeAreaView>
  );
}
