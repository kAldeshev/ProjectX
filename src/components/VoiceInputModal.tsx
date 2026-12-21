import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { padBottom } from '../utils/insets';
import { track, trackAdd } from '../utils/usage';
import { View, Modal, TextInput, TouchableOpacity, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { useDictation, DICTATION_SUPPORTED } from '../hooks/useDictation';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, spacing, radius } from '../theme';
import { haptic } from '../utils/haptics';
import { sheetWidth } from '../theme/layout';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import {
  parseVoiceInput, parseVoiceInputWithAI, ParsedTransaction, findCategoryInText, findAccountInText, pickFromListWithAI,
  aiOptionsFrom, findTransferAccounts, splitNote,
} from '../utils/voiceParser';
import { convert, hasRate, withSymbol, userCurrencies, addCurrency } from '../utils/currency';
import { getCategoryById, getExpenseCategories, getIncomeCategories } from '../data/categories';
import { useAccountsStore } from '../store/useAccountsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { RootStackParamList } from '../types';
import { tr } from '../i18n';
import { formatAmount } from '../utils/formatters';

type Nav = NativeStackNavigationProp<RootStackParamList>;

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Opened from one account's operations: use that account unless another one is said. */
  defaultAccountId?: string;
  /**
   * «Ввод одной строкой»: the same sheet without the microphone. The keyboard opens at once
   * and the typed line is split into amount, category, account and date as you type.
   */
  textOnly?: boolean;
}

/** What the sheet asks after the command when the voice did not settle it. */
type AskField = 'category' | 'account' | 'toAccount';
type ListenMode = 'command' | AskField;
/** The parsed command plus the accounts it resolved to (null while unknown); `toAccountId` for a transfer. */
/** `byAI`: the result came from the AI (the label says «Распознано (AI)»), not from the parser on the phone. */
type Parsed = ParsedTransaction & { accountId: string | null; toAccountId: string | null; byAI?: boolean };

const EXAMPLES = [
  'потратил 5000 еда наличными',
  'купил бензин 3500 вчера картой',
  'получил зарплату 150000',
  'заплатил за интернет 5000 дом',
  '1200 кофе',
  'перевёл 20000 с каспи на наличные',
  'бензин 3500 картой добавь в заметку заправка на Абая',
];

const SPEECH_SUPPORTED = DICTATION_SUPPORTED;

function joinText(before: string, heard: string): string {
  return [before, heard.trim()].filter(Boolean).join(' ');
}

/** Whether a missing category or account can be answered by voice. Off: the user picks it from the list. */
const ASK_BY_VOICE = false;

export function VoiceInputModal({ visible, onClose, defaultAccountId, textOnly = false }: Props) {
  const navigation = useNavigation<Nav>();
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [loading, setLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const accounts = useAccountsStore(s => s.accounts);
  const addTransaction = useTransactionsStore(s => s.add);
  const settings = useSettingsStore(s => s.settings);
  const customCategories = useCategoriesStore(s => s.customCategories);

  const accountNames = accounts.map(a => a.name);
  const categories = [...getExpenseCategories(), ...getIncomeCategories()].map(c => ({ id: c.id, name: c.name }));
  const categoriesOf = (type: ParsedTransaction['type']) => type === 'income' ? getIncomeCategories() : getExpenseCategories();

  const hasAI = !!(settings.aiApiKey && settings.aiProvider && settings.aiModel);
  const aiOptions = () => aiOptionsFrom(settings)!;

  // The account said in the command; otherwise this screen's account, or the only one there is.
  const resolveAccount = (hint: string | null, text: string): string | null => {
    // The hint may be just a kind («Банк»); the whole command can still name the account («каспи»).
    const said = hint ? findAccountInText(hint, accounts) ?? findAccountInText(text, accounts) : null;
    if (said) return said;
    if (hint) return null;   // something was said but it is ambiguous: ask
    if (defaultAccountId && accounts.some(a => a.id === defaultAccountId)) return defaultAccountId;
    return accounts.length === 1 ? accounts[0].id : null;
  };
  const withAccount = (p: ParsedTransaction, said: string): Parsed => {
    const main = splitNote(said).main;
    if (p.type !== 'transfer') return { ...p, accountId: resolveAccount(p.accountHint, main), toAccountId: null };
    // A transfer: the account the money leaves and the one it goes to. On an account's page,
    // that account is the one not named.
    let { from, to } = findTransferAccounts(main, p.accountHint, p.toAccountHint, accounts);
    const here = defaultAccountId && accounts.some(a => a.id === defaultAccountId) ? defaultAccountId : null;
    if (here && !from && to !== here) from = here;
    else if (here && !to && from !== here) to = here;
    return { ...p, accountId: from, toAccountId: to };
  };

  // When the category or the account was not said, the sheet asks for it and listens for the answer.
  // `listenMode` tells what the microphone is listening for right now.
  const [listenMode, setListenMode] = useState<ListenMode>('command');
  const listenModeRef = useRef<ListenMode>('command');
  const [askHeard, setAskHeard] = useState('');
  const [askError, setAskError] = useState('');
  const [askBusy, setAskBusy] = useState(false);
  const parsedRef = useRef<Parsed | null>(null);
  parsedRef.current = parsed;
  const textRef = useRef('');
  textRef.current = text;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  // Speech is recognised by the phone itself, always in Russian, whatever the keyboard layout.
  // On the computer (web/Electron) there is no recogniser, so the keyboard is used instead.
  const [speechError, setSpeechError] = useState('');
  const baseTextRef = useRef('');   // text that was there before the current dictation
  const dictation = useDictation({
    onPartial: heard => {
      if (listenModeRef.current !== 'command') setAskHeard(heard);
      else setText(joinText(baseTextRef.current, heard));
    },
    onFinal: async heard => {
      const mode = listenModeRef.current;
      if (mode !== 'command') { handleAnswer(mode, heard); return; }
      const full = joinText(baseTextRef.current, heard);
      const local = handleTextChange(full);
      const result = hasAI ? await handleAIParse(full) : local;
      askNextIfNeeded(result);
    },
    onError: message => {
      if (listenModeRef.current !== 'command') setAskError(message);
      else setSpeechError(message);
    },
  });
  const listening = dictation.listening;

  const setMode = (mode: ListenMode) => {
    listenModeRef.current = mode;
    setListenMode(mode);
  };

  const startListening = () => {
    setSpeechError('');
    setMode('command');
    baseTextRef.current = text.trim();
    dictation.start();
  };

  const startAnswerListening = (field: AskField) => {
    setMode(field);
    setAskHeard('');
    setAskError('');
    dictation.start();
  };

  const missingField = (p: Parsed | null): AskField | null => {
    if (!p?.amount) return null;
    if (p.type === 'transfer') return !p.accountId ? 'account' : !p.toAccountId ? 'toAccount' : null;
    if (!p.categoryId) return 'category';
    if (!p.accountId) return 'account';
    return null;
  };

  // Ask out loud only when the operation came from the voice and something is still unknown.
  // Switched off for now (ASK_BY_VOICE): the answer is chosen from the list.
  const askNextIfNeeded = (result: Parsed | null) => {
    const field = missingField(result);
    if (!ASK_BY_VOICE || !SPEECH_SUPPORTED || !field) return;
    setTimeout(() => {
      if (visibleRef.current && missingField(parsedRef.current) === field) startAnswerListening(field);
    }, 400);
  };

  const choose = (field: AskField, id: string, fromVoice: boolean) => {
    setAskError('');
    setAskHeard('');
    const current = parsedRef.current;
    if (!current) return;
    const next: Parsed = field === 'category' ? { ...current, categoryId: id }
      : field === 'toAccount' ? { ...current, toAccountId: id } : { ...current, accountId: id };
    parsedRef.current = next;
    setParsed(next);
    // Answered by voice: go straight on to the next question, if there is one.
    if (fromVoice) askNextIfNeeded(next);
  };

  const handleAnswer = async (field: AskField, answer: string) => {
    const current = parsedRef.current;
    if (!current) return;
    let id = field === 'category' ? findCategoryInText(answer, current.type === 'income' ? 'income' : 'expense') : findAccountInText(answer, accounts);
    if (!id && hasAI) {
      setAskBusy(true);
      try {
        const items = field === 'category'
          ? categoriesOf(current.type).map(c => ({ id: c.id, name: c.name }))
          : accounts.map(a => ({ id: a.id, name: a.name }));
        id = await pickFromListWithAI(answer, textRef.current, field === 'category' ? 'категорию' : 'счёт', items, aiOptions());
      } catch {
        // Fall through to the "not found" message; the user can pick from the list.
      } finally {
        setAskBusy(false);
      }
    }
    if (id) choose(field, id, true);
    else setAskError(tr('Не нашёл {v0} «{answer}». Скажите ещё раз или выберите ниже.', { v0: field === 'category' ? tr('категорию') : tr('счёт'), answer }));
  };
  const stopListening = dictation.stop;

  useEffect(() => {
    if (visible) {
      setText('');
      setParsed(null);
      setAiError('');
      setSpeechError('');
      setAskHeard('');
      setAskError('');
      setMode('command');
      baseTextRef.current = '';
      if (SPEECH_SUPPORTED && !textOnly) setTimeout(() => dictation.start(), 300);
      else setTimeout(() => (inputRef.current as any)?.focus(), 300);
    } else {
      dictation.abort();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const runLocalParse = (val: string): Parsed => {
    const result = withAccount(parseVoiceInput(val, { accountNames, customCategoryNames: customCategories.map(c => c.name), currencies: userCurrencies(settings) }), val);
    setParsed(result);
    return result;
  };

  const handleTextChange = (val: string): Parsed | null => {
    setText(val);
    setAiError('');
    setAskError('');
    if (val.trim().length > 2) return runLocalParse(val);
    setParsed(null);
    return null;
  };

  const handleAIParse = async (value: string = text): Promise<Parsed | null> => {
    if (!value.trim() || !hasAI) return null;
    track('ai_refine');
    setLoading(true);
    setAiError('');
    try {
      const result = await parseVoiceInputWithAI(value, { ...aiOptions(), accountNames, categories });
      // Whatever the model left empty is filled from the local parse.
      const local = parseVoiceInput(value, { accountNames, customCategoryNames: customCategories.map(c => c.name), currencies: userCurrencies(settings) });
      const same = result.type === local.type;
      const merged = withAccount({
        ...result,
        amount: result.amount ?? local.amount,
        currency: result.currency ?? (!result.amount || result.amount === local.amount ? local.currency : null),
        categoryId: result.type === 'transfer' ? null : result.categoryId ?? (same ? local.categoryId : null),
        accountHint: result.accountHint ?? (same ? local.accountHint : null),
        toAccountHint: result.toAccountHint ?? (same ? local.toAccountHint : null),
      }, value);
      merged.byAI = true;
      setParsed(merged);
      return merged;
    } catch (e: any) {
      setAiError(tr('Ошибка ИИ: ') + (e?.message ?? tr('неизвестная ошибка')));
      return runLocalParse(value);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = () => {
    if (!parsed || !parsed.amount || !parsed.accountId || missingField(parsed)) return;
    const money = moneyOf(parsed);
    if (!money.rateKnown) return;
    const transfer = parsed.type === 'transfer';
    // Amounts are kept in the account's currency; a transfer into another currency is converted by the rates.
    const accCur = money.accCur;
    const toCur = transfer ? curOf(parsed.toAccountId) : accCur;
    haptic.success();
    addTransaction({
      type: parsed.type,
      amount: money.value,
      categoryId: transfer ? '' : parsed.categoryId!,
      accountId: parsed.accountId,
      ...(transfer ? { toAccountId: parsed.toAccountId! } : {}),
      currency: accCur !== settings.currency ? accCur : undefined,
      toAmount: toCur !== accCur ? convert(money.value, accCur, toCur) : undefined,
      date: parsed.date,
      note: money.note,
      detail: '',
      tags: [],
      recurring: 'none',
      createdAt: new Date().toISOString(),
    });
    trackAdd(textOnly ? 'line' : 'voice');
    if (parsed.byAI) track('add_voice_ai');
    onClose();
    setText('');
    setParsed(null);
  };

  const curOf = (id: string | null) => accounts.find(a => a.id === id)?.currency || settings.currency;
  /** The amount as said and as kept on the account: «5 долларов» on a tenge account is 5 $ ≈ 2 600 ₸,
   *  and the note keeps the amount said. */
  const moneyOf = (p: Parsed) => {
    const amount = p.amount ?? 0;
    const accCur = curOf(p.accountId);
    const said = p.currency ?? accCur;
    const fmt = (v: number, code: string) => formatAmount(v, { ...withSymbol(settings, code), showCents: settings.showCents || !Number.isInteger(v) });
    if (said === accCur) return { accCur, said, rateKnown: true, value: amount, saidText: fmt(amount, said), keptText: '', note: p.note };
    const rateKnown = hasRate(said, settings) && hasRate(accCur, settings);
    const value = convert(amount, said, accCur, settings);
    const origin = tr('Исходная сумма: {amount}', { amount: fmt(amount, said) });
    return { accCur, said, rateKnown, value, saidText: fmt(amount, said), keptText: rateKnown ? fmt(value, accCur) : '',
      note: p.note ? `${p.note}\n${origin}` : origin };
  };

  const handleOpenFull = () => {
    if (!parsed) return;
    const money = parsed.amount ? moneyOf(parsed) : null;
    onClose();
    navigation.navigate('AddTransaction', {
      prefill: {
        type: parsed.type,
        amount: money?.rateKnown ? money.value : parsed.amount ?? undefined,
        categoryId: parsed.categoryId ?? undefined,
        accountId: parsed.accountId ?? defaultAccountId,
        toAccountId: parsed.toAccountId ?? undefined,
        date: parsed.date,
        note: money?.rateKnown ? money.note : parsed.note,
        from: textOnly ? 'line' : 'voice',
      },
    });
  };

  // A currency said with the amount and not known by its rate yet: add it and fetch today's rate.
  const saidCurrency = parsed?.currency;
  useEffect(() => {
    if (saidCurrency && !hasRate(saidCurrency, settings)) addCurrency(saidCurrency);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saidCurrency]);

  const cat = parsed?.categoryId ? getCategoryById(parsed.categoryId) : null;
  const account = parsed?.accountId ? accounts.find(a => a.id === parsed.accountId) ?? null : null;
  const toAccount = parsed?.toAccountId ? accounts.find(a => a.id === parsed.toAccountId) ?? null : null;
  const isTransfer = parsed?.type === 'transfer';
  const typeColor = isTransfer ? colors.transfer : parsed?.type === 'income' ? colors.income : colors.expense;
  const asking = missingField(parsed);
  const money = parsed?.amount ? moneyOf(parsed) : null;
  const canSave = !!(parsed && parsed.amount && parsed.amount > 0 && !asking && money?.rateKnown);
  const listeningForAnswer = listening && listenMode !== 'command' && listenMode === asking;
  const listeningForCommand = listening && listenMode === 'command';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <TouchableOpacity style={styles.backdrop} onPress={onClose} activeOpacity={1} />
        <View style={[styles.sheet, padBottom(styles.sheet, insets.bottom)]}>
          <View style={styles.header}>
            <View style={styles.handle} />
          </View>
          <View style={styles.titleRow}>
            <MaterialIcons name={textOnly ? 'short-text' : 'mic'} size={22} color={colors.primary} />
            <Text style={styles.title}>{textOnly ? tr('Ввод одной строкой') : tr('Быстрый ввод')}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Закрыть')} hitSlop={8} onPress={onClose} style={styles.closeBtn}>
              <MaterialIcons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {SPEECH_SUPPORTED && !textOnly && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Голосовой ввод')} hitSlop={8}
                style={[styles.micBig, listeningForCommand && { backgroundColor: colors.primary }]}
                onPress={listeningForCommand ? stopListening : startListening}
                activeOpacity={0.8}
              >
                <MaterialIcons name={listeningForCommand ? 'mic' : 'mic-none'} size={36} color={listeningForCommand ? colors.white : colors.primary} />
              </TouchableOpacity>
            )}
            {SPEECH_SUPPORTED && !textOnly && (
              <Text style={[styles.listenLabel, listeningForCommand && { color: colors.primary }]}>
                {listeningForCommand ? tr('Говорите… (нажмите, чтобы остановить)') : tr('Нажмите на микрофон, чтобы продиктовать')}
              </Text>
            )}
            {speechError ? <Text style={styles.aiError}>{speechError}</Text> : null}

            <View style={styles.inputWrap}>
              <MaterialIcons name="edit" size={18} color={colors.textTertiary} />
              <TextInput
                ref={inputRef}
                style={styles.input}
                value={text}
                onChangeText={handleTextChange}
                placeholder={tr('Опишите операцию...')}
                placeholderTextColor={colors.textTertiary}
                multiline={false}
                returnKeyType="done"
                onSubmitEditing={canSave ? handleSave : undefined}
                autoCorrect={false}
              />
              {text.length > 0 && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Очистить')} hitSlop={8} onPress={() => { setText(''); setParsed(null); }}>
                  <MaterialIcons name="cancel" size={18} color={colors.textTertiary} />
                </TouchableOpacity>
              )}
            </View>

            {hasAI && text.trim().length > 2 && (
              <TouchableOpacity style={styles.aiBtn} onPress={() => handleAIParse()} disabled={loading}>
                {loading
                  ? <ActivityIndicator size="small" color={colors.primary} />
                  : <MaterialIcons name="psychology" size={18} color={colors.primary} />}
                <Text style={styles.aiBtnText}>
                  {loading ? tr('Анализирую...') : tr('Уточнить через AI')}
                </Text>
              </TouchableOpacity>
            )}

            {aiError ? <Text style={styles.aiError}>{aiError}</Text> : null}

            <Text style={styles.hint}>
              {SPEECH_SUPPORTED
                ? tr('Скажите сумму, категорию и счёт. Текст можно поправить вручную.')
                : hasAI
                  ? tr('Введите текст, затем нажмите «Уточнить через AI».')
                  : tr('Введите текст операции.')}
              {textOnly ? tr(' Например: «кофе 1500 каспи» или «такси 2000 вчера».') : tr(' Для заметки скажите «добавь в заметку» и продиктуйте текст.')}
            </Text>

            {!text && (
              <View style={styles.examples}>
                <Text style={styles.examplesTitle}>{tr('Примеры:')}</Text>
                {EXAMPLES.map((ex, i) => (
                  <TouchableOpacity key={i} style={styles.exampleChip} onPress={() => handleTextChange(tr(ex))}>
                    <Text style={styles.exampleText}>{tr(ex)}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {parsed && parsed.amount && (
              <View style={styles.preview}>
                <Text style={styles.previewTitle}>
                  {parsed.byAI ? tr('Распознано (AI):') : tr('Распознано (без AI):')}
                </Text>
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>{tr('Тип')}</Text>
                  <View style={[styles.typeBadge, { backgroundColor: typeColor + '22' }]}>
                    <Text style={[styles.typeBadgeText, { color: typeColor }]}>
                      {isTransfer ? tr('Перевод') : parsed.type === 'expense' ? tr('Расход') : tr('Доход')}
                    </Text>
                  </View>
                </View>
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>{tr('Сумма')}</Text>
                  <Text style={[styles.previewValue, { color: typeColor, fontWeight: '700' }]}>
                    {money?.saidText}{money?.keptText ? ` ≈ ${money.keptText}` : ''}
                  </Text>
                </View>
                {money && !money.rateKnown && (
                  <Text style={[styles.previewValue, { color: colors.expense, fontSize: fontSize.sm }]}>
                    {tr('Нет курса {code}. Задайте его в «Настройки → Курс валют».', { code: money.said })}
                  </Text>
                )}
                {cat && (
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>{tr('Категория')}</Text>
                    <View style={styles.catWrap}>
                      <View style={[styles.catDot, { backgroundColor: cat.color }]} />
                      <Text style={styles.previewValue}>{cat.name}</Text>
                    </View>
                  </View>
                )}
                {account && (
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>{isTransfer ? tr('Со счета') : tr('Счёт')}</Text>
                    <Text style={styles.previewValue}>{account.name}</Text>
                  </View>
                )}
                {toAccount && (
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>{tr('На счет')}</Text>
                    <Text style={styles.previewValue}>{toAccount.name}</Text>
                  </View>
                )}
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>{tr('Дата')}</Text>
                  <Text style={styles.previewValue}>{parsed.date}</Text>
                </View>
                {parsed.note ? (
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>{tr('Заметка')}</Text>
                    <Text style={[styles.previewValue, { flex: 1, textAlign: 'right' }]} numberOfLines={1}>{parsed.note}</Text>
                  </View>
                ) : null}
              </View>
            )}

            {asking && parsed && (
              <View style={styles.askBox}>
                <View style={styles.askHeader}>
                  <MaterialIcons name="help-outline" size={20} color={colors.primary} />
                  <Text style={styles.askTitle}>
                    {asking === 'category' ? tr('К какой категории отнести?') : asking === 'toAccount' ? tr('На какой счёт?') : tr('С какого счёта?')}
                  </Text>
                  {ASK_BY_VOICE && SPEECH_SUPPORTED && (
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Голосовой ввод')} hitSlop={8}
                      style={[styles.askMic, listeningForAnswer && { backgroundColor: colors.primary }]}
                      onPress={listeningForAnswer ? stopListening : () => startAnswerListening(asking)}
                    >
                      <MaterialIcons name="mic" size={20} color={listeningForAnswer ? colors.white : colors.primary} />
                    </TouchableOpacity>
                  )}
                </View>
                <Text style={styles.askHint}>
                  {askBusy ? tr('Подбираю…')
                    : listeningForAnswer ? (askHeard || (asking === 'category' ? tr('Слушаю… назовите категорию') : tr('Слушаю… назовите счёт')))
                    : ASK_BY_VOICE && SPEECH_SUPPORTED ? tr('Скажите ответ (нажмите на микрофон) или выберите:') : tr('Выберите:')}
                </Text>
                {askBusy && <ActivityIndicator size="small" color={colors.primary} style={{ alignSelf: 'flex-start' }} />}
                {askError ? <Text style={styles.aiError}>{askError}</Text> : null}
                <View style={styles.askChips}>
                  {asking === 'category'
                    ? categoriesOf(parsed.type).map(c => (
                      <TouchableOpacity key={c.id} style={styles.askChip} onPress={() => { dictation.abort(); choose('category', c.id, false); }}>
                        <View style={[styles.catDot, { backgroundColor: c.color }]} />
                        <Text style={styles.askChipText}>{c.parentId ? `${getCategoryById(c.parentId)?.name ?? ''} › ${c.name}` : c.name}</Text>
                      </TouchableOpacity>
                    ))
                    : accounts.filter(a => asking === 'account' ? a.id !== parsed.toAccountId : a.id !== parsed.accountId).map(a => (
                      <TouchableOpacity key={a.id} style={styles.askChip} onPress={() => { dictation.abort(); choose(asking, a.id, false); }}>
                        <View style={[styles.catDot, { backgroundColor: a.color }]} />
                        <Text style={styles.askChipText}>{a.name}</Text>
                      </TouchableOpacity>
                    ))}
                </View>
              </View>
            )}

            {parsed && !parsed.amount && text.length > 2 && (
              <View style={styles.warnBox}>
                <MaterialIcons name="warning-amber" size={18} color={colors.warning} />
                <Text style={styles.warnText}>{tr('Не удалось определить сумму. Укажите число.')}</Text>
              </View>
            )}
          </ScrollView>

          <View style={styles.actions}>
            <TouchableOpacity style={[styles.actionBtn, styles.actionBtnSecondary]} onPress={parsed?.amount ? handleOpenFull : onClose}>
              <MaterialIcons name="edit" size={18} color={colors.text} />
              <Text style={styles.actionBtnTextSecondary}>{parsed?.amount ? tr('Редактировать') : tr('Отмена')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnPrimary, !canSave && styles.actionBtnDisabled]}
              onPress={handleSave}
              disabled={!canSave}
            >
              <MaterialIcons name="check" size={18} color={colors.white} />
              <Text style={styles.actionBtnTextPrimary}>{tr('Сохранить')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1 },
  sheet: { ...sheetWidth, backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '90%', paddingBottom: 24 },
  header: { alignItems: 'center', paddingTop: spacing.sm },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border },
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  title: { flex: 1, fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
  closeBtn: { padding: spacing.xs },
  scroll: { paddingHorizontal: spacing.lg },
  micBig: { alignSelf: 'center', width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary + '22', marginTop: spacing.xs, marginBottom: spacing.sm },
  listenLabel: { textAlign: 'center', fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: spacing.md },
  inputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.sm, marginBottom: spacing.sm },
  input: { flex: 1, fontSize: fontSize.md, color: colors.text, paddingVertical: spacing.sm, minHeight: 44 },
  aiBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.primaryBg, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginBottom: spacing.sm, alignSelf: 'flex-start' },
  aiBtnText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: '600' },
  aiError: { fontSize: fontSize.sm, color: colors.expense, marginBottom: spacing.sm },
  hint: { fontSize: fontSize.xs, color: colors.textTertiary, marginBottom: spacing.md },
  examples: { gap: spacing.sm, marginBottom: spacing.lg },
  examplesTitle: { fontSize: fontSize.sm, color: colors.textSecondary, fontWeight: '600' },
  exampleChip: { backgroundColor: colors.card, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  exampleText: { fontSize: fontSize.sm, color: colors.text },
  preview: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md, gap: spacing.sm },
  previewTitle: { fontSize: fontSize.sm, color: colors.textSecondary, fontWeight: '600', marginBottom: spacing.xs },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewLabel: { fontSize: fontSize.sm, color: colors.textSecondary },
  previewValue: { fontSize: fontSize.sm, color: colors.text },
  typeBadge: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.sm },
  typeBadgeText: { fontSize: fontSize.xs, fontWeight: '700' },
  catWrap: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  catDot: { width: 10, height: 10, borderRadius: 5 },
  askBox: { backgroundColor: colors.primary + '14', borderWidth: 1, borderColor: colors.primary + '55', borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md, gap: spacing.sm },
  askHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  askTitle: { flex: 1, fontSize: fontSize.md, fontWeight: '700', color: colors.text },
  askMic: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary + '22' },
  askHint: { fontSize: fontSize.sm, color: colors.textSecondary },
  askChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  askChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderRadius: radius.round, paddingHorizontal: spacing.md, paddingVertical: 6 },
  askChipText: { fontSize: fontSize.sm, color: colors.text },
  warnBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.warning + '22', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md },
  warnText: { fontSize: fontSize.sm, color: colors.warning, flex: 1 },
  actions: { flexDirection: 'row', paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.md, borderRadius: radius.round },
  actionBtnSecondary: { backgroundColor: colors.card },
  actionBtnPrimary: { backgroundColor: colors.primary },
  actionBtnDisabled: { opacity: 0.4 },
  actionBtnTextSecondary: { fontSize: fontSize.md, fontWeight: '600', color: colors.text },
  actionBtnTextPrimary: { fontSize: fontSize.md, fontWeight: '700', color: colors.white },
  });
}
