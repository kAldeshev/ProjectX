import React, { useMemo, useRef, useState } from 'react';
import { View, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useSettingsStore } from '../store/useSettingsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { SettingsHeader } from '../components/SettingsList';
import { AIMessage, aiOptionsFrom, askAIChat } from '../utils/voiceParser';
import { track } from '../utils/usage';
import { buildFinanceContext, FINANCE_SYSTEM } from '../utils/aiContext';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { haptic } from '../utils/haptics';
import { tr } from '../i18n';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const SUGGESTIONS = [
  'На что я трачу больше всего в этом месяце?',
  'Сравни расходы с прошлым месяцем',
  'Сколько я потратил на кафе за 3 месяца?',
  'Хватит ли денег до зарплаты?',
  'Где можно сэкономить?',
  'Какие подписки и регулярные платежи у меня есть?',
];

/** Questions about the user's own income and spending, answered by their AI provider. */
export function AskAIScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const settings = useSettingsStore(s => s.settings);
  const transactions = useTransactionsStore(s => s.transactions);
  const accounts = useAccountsStore(s => s.accounts);
  const budgets = useBudgetsStore(s => s.budgets);
  const ai = aiOptionsFrom(settings);

  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef<any>(null);

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy || !ai) return;
    haptic.selection();
    const history: AIMessage[] = [...messages, { role: 'user', text: q }];
    setMessages(history);
    setInput('');
    setError('');
    setBusy(true);
    try {
      // The data is rebuilt for each question, so a follow-up sees operations added meanwhile.
      const system = FINANCE_SYSTEM(buildFinanceContext(transactions, accounts, budgets, settings));
      track('ai_ask');
      const reply = await askAIChat(ai, system, history.slice(-12), { maxTokens: 8000, effort: 'medium' });
      setMessages([...history, { role: 'assistant', text: reply.trim() }]);
    } catch (e: any) {
      setError(tr('Не удалось получить ответ: {v0}', { v0: e?.message ?? e }));
      setMessages(messages);
      setInput(q);
    } finally {
      setBusy(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    }
  };

  if (!ai) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <SettingsHeader title={tr('Спросить ИИ')} colors={colors} />
        <View style={styles.center}>
          <MaterialIcons name="psychology" size={56} color={colors.textTertiary} />
          <Text style={styles.centerTitle}>{tr('ИИ не подключён')}</Text>
          <Text style={styles.centerText}>{tr('Подключите ИИ, чтобы задавать вопросы о доходах и расходах. Есть бесплатный вариант без ключа.')}</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.navigate('ConnectAI')}>
            <Text style={styles.primaryBtnText}>{tr('Подключить бесплатно')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('AiSettings')} hitSlop={8}>
            <Text style={styles.suggestionText}>{tr('У меня есть свой ключ')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Спросить ИИ')} colors={colors} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView ref={scrollRef} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
          {messages.length === 0 && (
            <>
              <Text style={styles.intro}>
                {tr('Спросите о своих доходах и расходах. Вместе с вопросом сервису ИИ отправляются итоги за год, операции за последние 90 дней, остатки на счетах, бюджеты, обязательные платежи и долги с именами людей.')}
              </Text>
              <View style={styles.suggestions}>
                {SUGGESTIONS.map(s => (
                  <TouchableOpacity key={s} style={styles.suggestion} onPress={() => ask(tr(s))}>
                    <Text style={styles.suggestionText}>{tr(s)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}
          {messages.map((m, i) => (
            <View key={i} style={[styles.bubble, m.role === 'user' ? styles.userBubble : styles.aiBubble]}>
              <Text style={[styles.bubbleText, m.role === 'user' && { color: colors.white }]} selectable>{m.text}</Text>
            </View>
          ))}
          {busy && (
            <View style={[styles.bubble, styles.aiBubble, { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }]}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.thinking}>{tr('Считаю…')}</Text>
            </View>
          )}
          {!!error && <Text style={styles.error}>{error}</Text>}
        </ScrollView>

        <View style={styles.inputRow}>
          {messages.length > 0 && (
            <TouchableOpacity onPress={() => { setMessages([]); setError(''); }} style={styles.iconBtn} accessibilityLabel={tr('Новый разговор')}>
              <MaterialIcons name="refresh" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder={tr('Ваш вопрос…')}
            placeholderTextColor={colors.textTertiary}
            multiline
            onSubmitEditing={() => ask(input)}
            blurOnSubmit
            returnKeyType="send"
          />
          <TouchableOpacity onPress={() => ask(input)} disabled={!input.trim() || busy}
            style={[styles.sendBtn, (!input.trim() || busy) && { opacity: 0.4 }]} accessibilityLabel={tr('Отправить')}>
            <MaterialIcons name="send" size={20} color={colors.white} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    scroll: { padding: spacing.md, gap: spacing.sm, flexGrow: 1 },
    intro: { ...T.subhead, color: colors.textSecondary, marginBottom: spacing.sm },
    suggestions: { gap: spacing.sm },
    suggestion: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
    suggestionText: { ...T.subhead, color: colors.primary },
    bubble: { maxWidth: '88%', borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
    userBubble: { alignSelf: 'flex-end', backgroundColor: colors.primary },
    aiBubble: { alignSelf: 'flex-start', backgroundColor: colors.card },
    bubbleText: { fontSize: fontSize.md, color: colors.text, lineHeight: 21 },
    thinking: { ...T.subhead, color: colors.textSecondary },
    error: { ...T.footnote, color: colors.expense, textAlign: 'center' },
    inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, padding: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    input: { flex: 1, maxHeight: 120, backgroundColor: colors.card, color: colors.text, fontSize: fontSize.md, borderRadius: 20, paddingHorizontal: spacing.md, paddingVertical: 10 },
    sendBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
    centerTitle: { ...T.headline, color: colors.text },
    centerText: { ...T.subhead, color: colors.textSecondary, textAlign: 'center' },
    primaryBtn: { backgroundColor: colors.primary, borderRadius: radius.round, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm + 2 },
    primaryBtnText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
  });
}
