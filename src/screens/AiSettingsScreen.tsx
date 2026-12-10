import React, { useState, useMemo } from 'react';
import { View, TextInput, TouchableOpacity, ScrollView, StyleSheet, Switch } from 'react-native';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSettingsStore } from '../store/useSettingsStore';
import { fontSize, spacing, radius, type as T } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { tr } from '../i18n';

type Provider = 'openai' | 'anthropic' | 'openrouter' | 'custom';

const PROVIDERS: { key: Provider; label: string; baseUrl: string; models: string[] }[] = [
  {
    key: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4-turbo', 'gpt-3.5-turbo'],
  },
  {
    key: 'anthropic',
    label: 'Anthropic (Claude)',
    baseUrl: 'https://api.anthropic.com/v1',
    models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'],
  },
  {
    key: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: ['openai/gpt-4o-mini', 'anthropic/claude-haiku', 'google/gemini-flash-1.5', 'mistralai/mistral-7b-instruct'],
  },
  {
    key: 'custom',
    label: 'Свой провайдер (OpenAI-совместимый)',
    baseUrl: '',
    models: [],
  },
];

export function AiSettingsScreen() {
  const navigation = useNavigation();
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const settings = useSettingsStore(s => s.settings);
  const updateSettings = useSettingsStore(s => s.update);

  const [apiKey, setApiKey] = useState(settings.aiApiKey ?? '');
  const [model, setModel] = useState(settings.aiModel ?? '');
  const [baseUrl, setBaseUrl] = useState(settings.aiBaseUrl ?? '');
  const [provider, setProvider] = useState<Provider>(settings.aiProvider ?? 'openai');
  const [showKey, setShowKey] = useState(false);

  const selectedProvider = PROVIDERS.find(p => p.key === provider)!;

  const handleSave = () => {
    updateSettings({
      aiProvider: provider,
      aiApiKey: apiKey.trim(),
      aiModel: model.trim() || selectedProvider.models[0] || '',
      aiBaseUrl: provider === 'custom' ? baseUrl.trim() : selectedProvider.baseUrl,
    });
    Alert.alert(tr('Сохранено'), tr('Настройки ИИ сохранены. Голосовой ввод теперь будет использовать AI для распознавания транзакций.'));
  };

  const handleClear = () => {
    Alert.alert(tr('Очистить'), tr('Удалить API-ключ и отключить AI?'), [
      { text: tr('Отмена'), style: 'cancel' },
      {
        text: tr('Очистить'), style: 'destructive',
        onPress: () => {
          updateSettings({ aiProvider: undefined, aiApiKey: undefined, aiModel: undefined, aiBaseUrl: undefined });
          setApiKey(''); setModel(''); setBaseUrl('');
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{tr('ИИ для голосового ввода')}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.infoBox}>
          <MaterialIcons name="info-outline" size={18} color={colors.info} />
          <Text style={styles.infoText}>
            {tr('Если API-ключ указан, голосовой ввод будет отправлять распознанный текст в LLM для точного определения суммы, категории, счёта и даты. Без ключа работает локальный парсер.')}
          </Text>
        </View>

        <Text style={styles.sectionLabel}>{tr('Провайдер')}</Text>
        <View style={styles.card}>
          {PROVIDERS.map(p => (
            <TouchableOpacity key={p.key} style={[styles.providerRow, provider === p.key && styles.providerRowActive]}
              onPress={() => { setProvider(p.key); setModel(''); if (p.key !== 'custom') setBaseUrl(p.baseUrl); }}>
              <Text style={[styles.providerLabel, provider === p.key && styles.providerLabelActive]}>{tr(p.label)}</Text>
              {provider === p.key && <MaterialIcons name="check" size={18} color={colors.primary} />}
            </TouchableOpacity>
          ))}
        </View>

        {provider === 'custom' && (
          <>
            <Text style={styles.sectionLabel}>Base URL</Text>
            <TextInput style={styles.input} value={baseUrl} onChangeText={setBaseUrl}
              placeholder="https://your-api.com/v1" placeholderTextColor={colors.textTertiary}
              autoCorrect={false} autoCapitalize="none" keyboardType="url" />
          </>
        )}

        <Text style={styles.sectionLabel}>{tr('API-ключ')}</Text>
        <View style={styles.inputRow}>
          <TextInput style={[styles.input, { flex: 1 }]} value={apiKey} onChangeText={setApiKey}
            placeholder={tr('Вставьте ключ...')} placeholderTextColor={colors.textTertiary}
            secureTextEntry={!showKey} autoCorrect={false} autoCapitalize="none" />
          <TouchableOpacity style={styles.eyeBtn} onPress={() => setShowKey(v => !v)}>
            <MaterialIcons name={showKey ? 'visibility-off' : 'visibility'} size={22} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionLabel}>{tr('Модель')}</Text>
        {selectedProvider.models.length > 0 ? (
          <View style={styles.card}>
            {selectedProvider.models.map(m => (
              <TouchableOpacity key={m} style={[styles.providerRow, model === m && styles.providerRowActive]}
                onPress={() => setModel(m)}>
                <Text style={[styles.providerLabel, model === m && styles.providerLabelActive]}>{m}</Text>
                {model === m && <MaterialIcons name="check" size={18} color={colors.primary} />}
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <TextInput style={styles.input} value={model} onChangeText={setModel}
            placeholder={tr('Название модели, напр. gpt-4o-mini')} placeholderTextColor={colors.textTertiary}
            autoCorrect={false} autoCapitalize="none" />
        )}

        {settings.aiApiKey ? (
          <View style={styles.activeBox}>
            <MaterialIcons name="check-circle" size={18} color={colors.success} />
            <Text style={[styles.infoText, { color: colors.success }]}>
              {tr('AI активен:')} {settings.aiProvider} / {settings.aiModel || 'модель по умолчанию'}
            </Text>
          </View>
        ) : null}

        <View style={styles.btnRow}>
          {settings.aiApiKey ? (
            <TouchableOpacity style={[styles.btn, styles.btnDanger]} onPress={handleClear}>
              <Text style={styles.btnDangerText}>{tr('Очистить')}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={[styles.btn, styles.btnPrimary, { flex: 1 }]} onPress={handleSave} disabled={!apiKey.trim()}>
            <Text style={styles.btnPrimaryText}>{tr('Сохранить')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
    backBtn: { padding: spacing.xs },
    title: { ...T.title2, color: colors.text },
    scroll: { padding: spacing.lg, gap: spacing.md },
    infoBox: { flexDirection: 'row', gap: spacing.sm, backgroundColor: `${colors.info}18`, borderRadius: radius.md, padding: spacing.md, alignItems: 'flex-start' },
    infoText: { fontSize: fontSize.sm, color: colors.textSecondary, flex: 1, lineHeight: 18 },
    activeBox: { flexDirection: 'row', gap: spacing.sm, backgroundColor: `${colors.success}18`, borderRadius: radius.md, padding: spacing.md, alignItems: 'center' },
    sectionLabel: { fontSize: fontSize.sm, color: colors.textSecondary, fontWeight: '600', marginTop: spacing.xs },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
    providerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    providerRowActive: { backgroundColor: colors.cardAlt },
    providerLabel: { fontSize: fontSize.md, color: colors.text },
    providerLabelActive: { color: colors.primary, fontWeight: '600' },
    input: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, color: colors.text, fontSize: fontSize.md },
    inputRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
    eyeBtn: { backgroundColor: colors.card, padding: spacing.md, borderRadius: radius.lg },
    btnRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
    btn: { padding: spacing.md, borderRadius: radius.round, alignItems: 'center' },
    btnPrimary: { backgroundColor: colors.primary },
    btnPrimaryText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
    btnDanger: { backgroundColor: colors.card, paddingHorizontal: spacing.lg },
    btnDangerText: { color: colors.expense, fontWeight: '600', fontSize: fontSize.md },
  });
}
