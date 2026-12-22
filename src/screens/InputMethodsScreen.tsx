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
import { aiOptionsFrom } from '../utils/voiceParser';
import { bankSupported } from '../utils/native';
import { RootStackParamList } from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * Every way of recording an operation in one place, each of which can be switched off so
 * the Операции screen shows only what the user actually uses. One way of input always stays on.
 */
export function InputMethodsScreen() {
  const colors = useColors();
  const navigation = useNavigation<Nav>();
  const settings = useSettingsStore(s => s.settings);
  const update = useSettingsStore(s => s.update);
  const learnedCount = useCategoryMemoryStore(s => Object.keys(s.memory).length);
  const hasAi = !!aiOptionsFrom(settings);
  // The ways of input that can add an operation right now; the last one cannot be turned off.
  const on = {
    formInputEnabled: settings.formInputEnabled !== false,
    voiceInputEnabled: settings.voiceInputEnabled !== false,
    receiptInputEnabled: settings.receiptInputEnabled !== false && hasAi,
    lineInputEnabled: settings.lineInputEnabled !== false,
    stepInputEnabled: settings.stepInputEnabled !== false,
  };
  const set = (key: keyof typeof on, v: boolean) => {
    if (!v && Object.entries(on).filter(([k, x]) => x && k !== key).length === 0) {
      Alert.alert(tr('Нужен хотя бы один способ'), tr('Чтобы добавлять операции, оставьте включённым хотя бы один способ ввода.'));
      return;
    }
    update({ [key]: v });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Способы заполнения')} colors={colors} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }} showsVerticalScrollIndicator={false}>
        <Group
          title={tr('Кнопки на экране «Операции»')}
          footer={tr('Выключенные способы исчезают с экрана «Операции». Хотя бы один способ ввода остаётся включённым.')}
          colors={colors}
        >
          <Row
            icon="add" tint="#0A84FF" label={tr('Обычная форма «+»')} hint={tr('Все поля операции на одном экране')}
            toggle={on.formInputEnabled} onToggle={v => set('formInputEnabled', v)} colors={colors}
          />
          <Row
            icon="mic" tint="#FF375F" label={tr('Голосовой ввод')}
            hint={hasAi ? tr('Скажите, например: «кофе 1500 с карты»') : tr('Нужен подключённый ИИ')}
            toggle={on.voiceInputEnabled} onToggle={v => set('voiceInputEnabled', v)} colors={colors}
          />
          <Row
            icon="receipt-long" tint="#FF9F0A" label={tr('Чек по фото')} hint={hasAi ? tr('ИИ разложит покупки по категориям') : tr('Нужен подключённый ИИ')}
            toggle={settings.receiptInputEnabled !== false} onToggle={v => set('receiptInputEnabled', v)} colors={colors}
          />
          <Row
            icon="short-text" tint="#30B0C7" label={tr('Ввод одной строкой')}
            hint={hasAi ? tr('Напишите «кофе 1500 каспи» — поля заполнятся сами') : tr('Нужен подключённый ИИ')}
            toggle={on.lineInputEnabled} onToggle={v => set('lineInputEnabled', v)} colors={colors}
          />
          <Row
            icon="touch-app" tint="#5E5CE6" label={tr('Пошаговый ввод')} hint={tr('Заполнение каждого поля по очереди')}
            toggle={on.stepInputEnabled} onToggle={v => set('stepInputEnabled', v)} colors={colors}
          />
          <Row
            icon="star" tint="#FFCC02" label={tr('Избранное')} hint={tr('Готовые операции в одно касание')}
            toggle={settings.favoritesEnabled !== false} onToggle={v => update({ favoritesEnabled: v })} colors={colors} last
          />
        </Group>

        {bankSupported && (
          <Group title={tr('Без ввода')} colors={colors}>
            <Row icon="notifications-active" tint="#FF9F0A" label={tr('Из уведомлений банка')} value={settings.bankInputEnabled ? tr('Вкл.') : tr('Выкл.')}
              onPress={() => navigation.navigate('BankInput')} colors={colors} last />
          </Group>
        )}

        <Group
          title={tr('Как показывать кнопки')}
          footer={settings.inputButtonsMode === 'menu'
            ? tr('На экране одна кнопка «+». Нажмите её — появятся все включённые способы.')
            : tr('Каждый включённый способ — отдельная кнопка на экране.')}
          colors={colors}
        >
          <Row icon="view-agenda" tint="#0A84FF" label={tr('Все кнопки сразу')}
            value={settings.inputButtonsMode !== 'menu' ? '✓' : undefined} onPress={() => update({ inputButtonsMode: 'separate' })} colors={colors} />
          <Row icon="add-circle" tint="#0A84FF" label={tr('Одной кнопкой')}
            value={settings.inputButtonsMode === 'menu' ? '✓' : undefined} onPress={() => update({ inputButtonsMode: 'menu' })} colors={colors} last />
        </Group>

        <Group
          title={tr('Помощники')}
          footer={tr('Приложение запоминает, какую категорию вы выбираете для слов из заметки, и в следующий раз подставляет её само. Сейчас запомнено: {learnedCount}. Данные хранятся только на этом устройстве.', { learnedCount })}
          colors={colors}
        >
          <Row
            icon="psychology" tint="#64D2FF" label={tr('ИИ / API')} value={hasAi ? tr('Вкл.') : tr('Выкл.')}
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
