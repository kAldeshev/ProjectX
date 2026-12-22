import React, { useState, useMemo, useEffect } from 'react';
import { View, TextInput, TouchableOpacity, ScrollView, StyleSheet, Switch, Modal, Linking } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { disconnectOpenRouter } from '../utils/openrouter';
import { useSettingsStore } from '../store/useSettingsStore';
import { fontSize, spacing, radius, type as T } from '../theme';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { tr } from '../i18n';

type Provider = 'openai' | 'anthropic' | 'openrouter' | 'google' | 'nvidia' | 'groq' | 'custom';
/** How well a model does each job: reading receipts from a photo (OCR), voice (audio), and text.
 *  No mark: the model cannot do it («отсутствует»). The marks are estimates, not tested by a person. */
type Level = 'Отлично' | 'Хорошо' | 'Плохо';
type Model = { id: string; ocr?: Level; voice?: Level; text: Level };

/** The line under a model: «OCR чеков: отлично · Распознавание текста: хорошо». */
function modelNote(m: Model): string {
  const part = (label: string, l?: Level) => tr(label, { level: (l ? tr(l) : tr('Отсутствует')).toLowerCase() });
  return [part('OCR чеков: {level}', m.ocr), part('Распознавание голоса: {level}', m.voice), part('Распознавание текста: {level}', m.text)].join(' · ');
}

const PROVIDERS: { key: Provider; label: string; baseUrl: string; models: Model[] }[] = [
  {
    key: 'google',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    models: [
      { id: 'gemini-3.5-flash-lite', ocr: 'Хорошо', voice: 'Хорошо', text: 'Хорошо' },
      { id: 'gemini-3.1-flash-lite', ocr: 'Хорошо', voice: 'Хорошо', text: 'Хорошо' },
      { id: 'gemini-3.8-flash', ocr: 'Отлично', voice: 'Отлично', text: 'Отлично' },
      { id: 'gemini-3.6-flash', ocr: 'Отлично', voice: 'Отлично', text: 'Отлично' },
    ],
  },
  {
    key: 'nvidia',
    label: 'NVIDIA',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    models: [
      { id: 'nvidia/nemotron-3.5-super-vl-120b-a12b', ocr: 'Хорошо', text: 'Хорошо' },
      { id: 'google/gemma-4-31b-it', text: 'Хорошо' },
      { id: 'deepseek-ai/deepseek-v4.1-flash', text: 'Отлично' },
      { id: 'openai/gpt-oss-20b', text: 'Хорошо' },
      { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', text: 'Хорошо' },
    ],
  },
  {
    key: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: [
      { id: 'openai/gpt-oss-120b', text: 'Отлично' },
      { id: 'openai/gpt-oss-20b', text: 'Хорошо' },
      { id: 'qwen/qwen3.8-27b', text: 'Хорошо' },
    ],
  },
  {
    key: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: [
      { id: 'google/gemma-4-31b-it:free', text: 'Хорошо' },
      { id: 'google/gemini-3.5-flash-lite', ocr: 'Хорошо', voice: 'Хорошо', text: 'Хорошо' },
      { id: 'anthropic/claude-haiku-5.5', ocr: 'Хорошо', text: 'Отлично' },
      { id: 'openai/gpt-5.6-luna', ocr: 'Отлично', text: 'Отлично' },
    ],
  },
  {
    key: 'anthropic',
    label: 'Anthropic (Claude)',
    baseUrl: 'https://api.anthropic.com/v1',
    models: [
      { id: 'claude-haiku-5-5', ocr: 'Хорошо', text: 'Отлично' },
      { id: 'claude-sonnet-5-5', ocr: 'Отлично', text: 'Отлично' },
      { id: 'claude-opus-5-5', ocr: 'Отлично', text: 'Отлично' },
    ],
  },
  {
    key: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: [
      { id: 'gpt-5.6-luna', ocr: 'Отлично', text: 'Отлично' },
      { id: 'gpt-5.4-mini', ocr: 'Хорошо', text: 'Хорошо' },
      { id: 'gpt-5.4-nano', ocr: 'Плохо', text: 'Хорошо' },
      { id: 'gpt-5.6-terra', ocr: 'Отлично', text: 'Отлично' },
    ],
  },
  {
    key: 'custom',
    label: 'Свой провайдер (OpenAI-совместимый)',
    baseUrl: '',
    models: [],
  },
];

/** Where and how to get a key for each provider; shown under the provider list. */
const HELP: Record<Provider, { url?: string; text: string }> = {
  google: { url: 'https://aistudio.google.com/apikey', text: '1. Откройте aistudio.google.com и войдите аккаунтом Google.\n2. Нажмите «Get API key» → «Create API key».\n3. Скопируйте ключ (начинается с AIza) и вставьте ниже.\nБесплатно, карта не нужна. Около 500 запросов в день на Flash-Lite.' },
  nvidia: { url: 'https://build.nvidia.com', text: '1. Откройте build.nvidia.com и зарегистрируйтесь (NVIDIA Developer).\n2. Подтвердите номер телефона — некоторые страны не поддерживаются.\n3. Нажмите «Get API Key» → «Generate Key».\n4. Скопируйте ключ (начинается с nvapi-) и вставьте ниже.\nБесплатно, около 40 запросов в минуту. NVIDIA может сохранять запросы для улучшения своих моделей.' },
  groq: { url: 'https://console.groq.com/keys', text: '1. Откройте console.groq.com и войдите (через Google или почту).\n2. Раздел «API Keys» → «Create API Key».\n3. Скопируйте ключ (начинается с gsk_) и вставьте ниже — он показывается только один раз.\nБесплатно, но фото чеков не понимает.' },
  openrouter: { url: 'https://openrouter.ai/keys', text: '1. Откройте openrouter.ai и зарегистрируйтесь.\n2. Меню → «Keys» → «Create Key».\n3. Скопируйте ключ (начинается с sk-or-) и вставьте ниже.\nМодели с пометкой «бесплатно» — до 50 запросов в день. Остальные платные: пополните баланс в разделе «Credits».' },
  anthropic: { url: 'https://console.anthropic.com/settings/keys', text: '1. Откройте console.anthropic.com и зарегистрируйтесь.\n2. Пополните баланс в разделе «Billing» (от $5).\n3. Раздел «API Keys» → «Create Key».\n4. Скопируйте ключ (начинается с sk-ant-) и вставьте ниже.\nПлатно, бесплатного тарифа нет.' },
  openai: { url: 'https://platform.openai.com/api-keys', text: '1. Откройте platform.openai.com и зарегистрируйтесь.\n2. Пополните баланс в разделе «Billing» (от $5).\n3. Раздел «API keys» → «Create new secret key».\n4. Скопируйте ключ (начинается с sk-) и вставьте ниже.\nПлатно, бесплатного тарифа нет.' },
  custom: { text: 'Подходит любой сервис с OpenAI-совместимым API. В его документации найдите адрес (Base URL, обычно заканчивается на /v1), получите ключ и узнайте название модели.' },
};

const OWN = '__own__';
/** The first two choices of the provider list: no AI at all, and the free one without a key. */
type Choice = Provider | 'off' | 'standard';

type Option = { value: string; label: string; note?: string };

/** A field that opens a list to pick one option from. */
function Dropdown({ value, options, onChange, colors, styles }: {
  value: string; options: Option[]; onChange: (v: string) => void; colors: ColorPalette; styles: ReturnType<typeof makeStyles>;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find(o => o.value === value);
  return (
    <>
      <TouchableOpacity style={styles.dropdown} onPress={() => setOpen(true)}>
        <View style={{ flex: 1 }}>
          <Text style={styles.providerLabel} numberOfLines={1}>{current?.label ?? '—'}</Text>
          {current?.note ? <Text style={styles.note}>{current.note}</Text> : null}
        </View>
        <MaterialIcons name="arrow-drop-down" size={26} color={colors.textSecondary} />
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setOpen(false)}>
          <View style={styles.sheet}>
            <ScrollView>
              {options.map(o => (
                <TouchableOpacity key={o.value} style={[styles.providerRow, o.value === value && styles.providerRowActive]}
                  onPress={() => { onChange(o.value); setOpen(false); }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.providerLabel, o.value === value && styles.providerLabelActive]}>{o.label}</Text>
                    {o.note ? <Text style={styles.note}>{o.note}</Text> : null}
                  </View>
                  {o.value === value && <MaterialIcons name="check" size={18} color={colors.primary} />}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

export function AiSettingsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const settings = useSettingsStore(s => s.settings);
  const updateSettings = useSettingsStore(s => s.update);

  const [apiKey, setApiKey] = useState(settings.aiApiKey ?? '');
  const [model, setModel] = useState(settings.aiModel ?? (PROVIDERS.find(p => p.key === (settings.aiProvider ?? 'google'))?.models[0]?.id ?? ''));
  const [baseUrl, setBaseUrl] = useState(settings.aiBaseUrl ?? '');
  const [provider, setProvider] = useState<Provider>(settings.aiProvider ?? 'google');
  // Older versions had no mode: a saved key means the user's own provider.
  const mode = settings.aiMode ?? (settings.aiApiKey ? 'own' : 'off');
  const [choice, setChoice] = useState<Choice>(mode === 'own' ? settings.aiProvider ?? 'google' : mode);
  const own = choice !== 'off' && choice !== 'standard';
  // Connected on the other screen, or disconnected here.
  useEffect(() => { if (settings.aiMode === 'standard' || settings.aiMode === 'off') setChoice(settings.aiMode); }, [settings.aiMode]);
  const [showKey, setShowKey] = useState(false);
  // Open by default until a key is saved.
  const [showHelp, setShowHelp] = useState(!settings.aiApiKey);

  const selectedProvider = PROVIDERS.find(p => p.key === provider) ?? PROVIDERS[0];
  // A saved model that is not in the list is shown as typed in by hand.
  const [ownModel, setOwnModel] = useState(() => !!settings.aiModel && !selectedProvider.models.some(m => m.id === settings.aiModel));

  const handleSave = () => {
    updateSettings({
      aiMode: 'own',
      aiProvider: provider,
      aiApiKey: apiKey.trim(),
      aiModel: model.trim() || selectedProvider.models[0]?.id || '',
      aiBaseUrl: provider === 'custom' ? baseUrl.trim() : selectedProvider.baseUrl,
    });
    Alert.alert(tr('Сохранено'), tr('Настройки ИИ сохранены.'));
  };

  const handleClear = () => {
    Alert.alert(tr('Очистить'), tr('Удалить API-ключ и отключить AI?'), [
      { text: tr('Отмена'), style: 'cancel' },
      {
        text: tr('Очистить'), style: 'destructive',
        onPress: () => {
          updateSettings({ aiMode: 'off', aiProvider: undefined, aiApiKey: undefined, aiModel: undefined, aiBaseUrl: undefined });
          setApiKey(''); setModel(''); setBaseUrl('');
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{tr('ИИ / API')}</Text>
      </View>

      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.infoBox}>
          <MaterialIcons name="info-outline" size={18} color={colors.info} />
          <Text style={styles.infoText}>
            {tr('Если ИИ подключён, голосовой ввод и ввод одной строкой будут отправлять текст в LLM для точного определения суммы, категории, счёта и даты. Также будут работать «Спросить ИИ» и чек по фото. Без ИИ операции разбирает само приложение.')}
          </Text>
        </View>

        <Text style={styles.sectionLabel}>{tr('Провайдер')}</Text>
        <Dropdown value={choice} colors={colors} styles={styles}
          options={[
            { value: 'off', label: tr('Без ИИ'), note: tr('Операции разбирает само приложение, без интернета') },
            { value: 'standard', label: tr('Стандартный ИИ'), note: tr('Бесплатно, без ключа: вход через OpenRouter') },
            ...PROVIDERS.map(p => ({ value: p.key, label: tr(p.label) })),
          ]}
          onChange={v => {
            setChoice(v as Choice);
            if (v === 'off') { updateSettings({ aiMode: 'off' }); return; }
            if (v === 'standard') {
              if (settings.aiStandardKey) updateSettings({ aiMode: 'standard' });
              else navigation.navigate('ConnectAI');
              return;
            }
            const p = PROVIDERS.find(x => x.key === v)!;
            setProvider(p.key); setModel(p.models[0]?.id ?? ''); setOwnModel(false);
            if (p.key !== 'custom') setBaseUrl(p.baseUrl);
          }} />

        {choice === 'standard' && (settings.aiStandardKey ? (
          <>
            <View style={styles.activeBox}>
              <MaterialIcons name="check-circle" size={18} color={colors.success} />
              <Text style={[styles.infoText, { color: colors.success }]}>{tr('Стандартный ИИ подключён. До 50 запросов в день.')}</Text>
            </View>
            <TouchableOpacity style={[styles.btn, styles.btnDanger]} onPress={() => Alert.alert(tr('Отключить ИИ?'),
              tr('Приложение забудет вход. Сам ключ можно удалить на openrouter.ai → Keys.'), [
                { text: tr('Отмена'), style: 'cancel' },
                { text: tr('Отключить'), style: 'destructive', onPress: disconnectOpenRouter },
              ])}>
              <Text style={styles.btnDangerText}>{tr('Отключить')}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={() => navigation.navigate('ConnectAI')}>
            <Text style={styles.btnPrimaryText}>{tr('Подключить')}</Text>
          </TouchableOpacity>
        ))}

        {own && <>
        <TouchableOpacity style={styles.helpHead} onPress={() => setShowHelp(v => !v)}>
          <MaterialIcons name="help-outline" size={18} color={colors.info} />
          <Text style={styles.helpTitle}>{tr('Как получить ключ')}</Text>
          <MaterialIcons name={showHelp ? 'expand-less' : 'expand-more'} size={22} color={colors.textSecondary} />
        </TouchableOpacity>
        {showHelp && (
          <View style={styles.helpBox}>
            <Text style={styles.helpText}>{tr(HELP[provider].text)}</Text>
            {HELP[provider].url ? (
              <TouchableOpacity style={styles.helpLink} onPress={() => Linking.openURL(HELP[provider].url!)}>
                <MaterialIcons name="open-in-new" size={16} color={colors.primary} />
                <Text style={styles.helpLinkText}>{tr('Открыть сайт')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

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
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Показать ключ')} hitSlop={8} style={styles.eyeBtn} onPress={() => setShowKey(v => !v)}>
            <MaterialIcons name={showKey ? 'visibility-off' : 'visibility'} size={22} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionLabel}>{tr('Модель')}</Text>
        {selectedProvider.models.length > 0 && (
          <Dropdown value={ownModel ? OWN : model} colors={colors} styles={styles}
            options={[
              ...selectedProvider.models.map(m => ({ value: m.id, label: m.id, note: modelNote(m) })),
              { value: OWN, label: tr('Своя модель…'), note: tr('впишите название вручную') },
            ]}
            onChange={v => { if (v === OWN) { setOwnModel(true); setModel(''); } else { setOwnModel(false); setModel(v); } }} />
        )}
        {selectedProvider.models.length > 0 && (
          <Text style={styles.note}>{tr('Оценки моделей составлены автоматически и человеком не проверялись.')}</Text>
        )}
        {/* Any other model of the provider can be typed in; the list only holds common ones. */}
        {(ownModel || selectedProvider.models.length === 0) && (
          <TextInput style={styles.input} value={model} onChangeText={setModel}
            placeholder={tr('Название модели, напр. gpt-4o-mini')}
            placeholderTextColor={colors.textTertiary} autoCorrect={false} autoCapitalize="none" />
        )}

        {settings.aiApiKey && mode === 'own' ? (
          <View style={styles.activeBox}>
            <MaterialIcons name="check-circle" size={18} color={colors.success} />
            <Text style={[styles.infoText, { color: colors.success }]}>
              {tr('AI активен:')} {settings.aiProvider} / {settings.aiModel || tr('модель по умолчанию')}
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
        </>}
      </KeyboardAwareScrollView>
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
    dropdown: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg, paddingLeft: spacing.md, paddingRight: spacing.sm, paddingVertical: spacing.sm, minHeight: 48 },
    helpHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
    helpTitle: { flex: 1, fontSize: fontSize.sm, color: colors.info, fontWeight: '600' },
    helpBox: { backgroundColor: `${colors.info}18`, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
    helpText: { fontSize: fontSize.sm, color: colors.text, lineHeight: 20 },
    helpLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start' },
    helpLinkText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: '600' },
    note: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: spacing.lg },
    sheet: { backgroundColor: colors.card, borderRadius: radius.lg, maxHeight: '75%', overflow: 'hidden' },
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
