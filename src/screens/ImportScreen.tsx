import React, { useMemo, useState } from 'react';
import { View, TextInput, TouchableOpacity, ScrollView, StyleSheet, Modal } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { fontSize, spacing, radius, type as T } from '../theme';
import { ActivityIndicator } from 'react-native';
import { pickExcelFile } from '../utils/files';
import { readSheet } from '../utils/xlsx/reader';
import { parseBudgetRows } from '../utils/report/budgetTemplate';
import { downloadBudgetPlan, applyBudgetRows, previewBudgetPlan, applyBudgetPlan, PlanPreview, PlanApplyMode } from '../utils/report/appReport';
import { isBudgetPlan, parseBudgetPlan, ParsedPlan } from '../utils/report/budgetPlan';
import { formatMonthYear } from '../utils/dateUtils';
import { formatAmount } from '../utils/formatters';
import { useSettingsStore } from '../store/useSettingsStore';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { Account } from '../types';
import { pickTextFile } from '../utils/files';
import { tr, getLang, LANGUAGES } from '../i18n';

export function ImportScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation();
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [error, setError] = useState('');
  const [budgetBusy, setBudgetBusy] = useState<'template' | 'import' | null>(null);
  const [plan, setPlan] = useState<{ parsed: ParsedPlan; preview: PlanPreview } | null>(null);
  const [planMode, setPlanMode] = useState<PlanApplyMode>('replace');
  const [langPick, setLangPick] = useState<string | null>(null);
  const settings = useSettingsStore(s => s.settings);
  const money = (v: number) => formatAmount(Math.round(v), settings);
  const monthTitle = (key: string) => formatMonthYear(new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1));

  const updateSettings = useSettingsStore(s => s.update);
  const applyPlan = () => {
    if (!plan) return;
    // The file holds budgets by category: in the «total limit» mode they would not be used.
    if ((settings.budgetMode ?? 'limit') === 'limit') {
      Alert.alert(tr('Нужен другой режим'), tr('В файле бюджеты по категориям. В режиме «Общий лимит» бюджеты категорий не используются, поэтому план из файла не будет виден и не будет учитываться. Чтобы он заработал, переключитесь на «Бюджет» (лимит — сумма бюджетов) или «Комбинированный» (ваш общий лимит и бюджеты категорий внутри него).'), [
        { text: tr('Отмена'), style: 'cancel' },
        { text: tr('Комбинированный'), onPress: () => { updateSettings({ budgetMode: 'combined' }); doApplyPlan(); } },
        { text: tr('Бюджет'), onPress: () => { updateSettings({ budgetMode: 'budget' }); doApplyPlan(); } },
      ]);
      return;
    }
    doApplyPlan();
  };
  const doApplyPlan = () => {
    if (!plan) return;
    const r = applyBudgetPlan(plan.parsed, planMode);
    setPlan(null);
    Alert.alert(tr('Бюджет загружен'), [
      tr('Новых бюджетов: {v0}', { v0: r.added }),
      tr('Обновлено бюджетов: {v0}', { v0: r.updated }),
      r.created ? tr('Создано категорий: {v0}', { v0: r.created }) : '',
      r.skipped ? tr('Пропущено строк: {v0}', { v0: r.skipped }) : '',
    ].filter(Boolean).join(String.fromCharCode(10)));
  };

  const addTransaction = useTransactionsStore(s => s.add);
  const transactions = useTransactionsStore(s => s.transactions);
  const accounts = useAccountsStore(s => s.accounts);
  const addImported = useAccountsStore(s => s.addImported);

  const handleParse = (source = text) => {
    setError('');
    setPreview(null);
    try {
      const clean = source.replace(/^\uFEFF/, '').trim();
      const start = clean.search(/[\[{]/);
      let data = JSON.parse(start > 0 ? clean.slice(start) : clean);
      // A full backup keeps everything under «data».
      if (data && data.data && Array.isArray(data.data.transactions)) data = data.data;
      // Accept: { transactions, accounts } or just array of transactions
      if (Array.isArray(data)) {
        setPreview({ transactions: data, accounts: [] });
      } else if (data.transactions && Array.isArray(data.transactions)) {
        setPreview(data);
      } else {
        setError(tr('Неверный формат. Ожидается массив транзакций или объект {transactions:[...]}'));
      }
    } catch (e) {
      setError(tr('Ошибка парсинга JSON: ') + String(e));
    }
  };

  /** Operations whose account is not in the app get it created: from the file's own list when it has one,
   *  otherwise by the name in the operation (accountName / account), otherwise as «Импорт». */
  const resolveAccounts = (txList: any[]) => {
    const fileAccounts: any[] = Array.isArray(preview?.accounts) ? preview.accounts : [];
    const byId = new Map<string, string>(accounts.map(a => [a.id, a.id]));
    const byName = new Map<string, string>(accounts.map(a => [a.name.trim().toLowerCase(), a.id]));
    const created: Account[] = [];
    let n = 0;
    const make = (id: string, src: any, name: string): string => {
      const liability = src?.assetType === 'liability' || ['loan', 'debt'].includes(src?.type);
      const acc: Account = {
        id, name, type: src?.type ?? 'card', groupId: src?.groupId ?? (liability ? 'g_loan' : 'g_bank'),
        assetType: liability ? 'liability' : 'asset', balance: 0, openingBalance: Number(src?.openingBalance ?? 0) || 0,
        currency: src?.currency ?? accounts[0]?.currency ?? 'KZT', color: src?.color ?? (liability ? '#FF453A' : '#0A84FF'),
        icon: src?.icon ?? 'account-balance', isDefault: false, includeInTotal: src?.includeInTotal ?? true,
        note: src?.note ?? tr('Создан при импорте'), sortOrder: accounts.length + created.length,
        createdAt: new Date().toISOString(),
      };
      created.push(acc);
      byId.set(id, id);
      byName.set(name.trim().toLowerCase(), id);
      return id;
    };
    const idFor = (tx: any, field: 'accountId' | 'toAccountId'): string | undefined => {
      // The account may come as an id, a name, or an object { id, name } under «account».
      const obj = field === 'accountId' ? tx.account : tx.toAccount;
      const rawId = tx[field] ?? (obj && typeof obj === 'object' ? obj.id : undefined);
      const rawName = field === 'accountId' ? (tx.accountName ?? (typeof obj === 'object' ? obj?.name : obj)) : (tx.toAccountName ?? (typeof obj === 'object' ? obj?.name : obj));
      if (rawId && byId.has(rawId)) return rawId;
      if (rawId) {
        const src = fileAccounts.find(a => a.id === rawId) ?? (obj && typeof obj === 'object' ? obj : undefined);
        const name = String(src?.name ?? rawName ?? '').trim();
        if (name && byName.has(name.toLowerCase())) return byName.get(name.toLowerCase());
        return make(rawId, src, name || tr('Импорт {v0}', { v0: ++n > 1 ? n : '' }).trim());
      }
      if (rawName) {
        const name = String(rawName).trim();
        return byName.get(name.toLowerCase()) ?? make(`acc_${Date.now()}_${created.length}`, null, name);
      }
      return undefined;
    };
    const ids = txList.map(tx => ({ accountId: idFor(tx, 'accountId'), toAccountId: tx.toAccountId || tx.toAccountName || tx.toAccount ? idFor(tx, 'toAccountId') : undefined }));
    return { ids, created };
  };

  const handleImport = () => {
    if (!preview) return;
    const txList: any[] = preview.transactions ?? [];
    const existing = new Set(transactions.map(t => t.id));
    const { ids, created } = resolveAccounts(txList);
    let fallback = accounts[0]?.id;
    if (!fallback && txList.some((_, i) => !ids[i].accountId)) {
      fallback = `acc_${Date.now()}_import`;
      created.push({
        id: fallback, name: tr('Импорт'), type: 'card', groupId: 'g_bank', assetType: 'asset', balance: 0, openingBalance: 0,
        currency: 'KZT', color: '#0A84FF', icon: 'account-balance', isDefault: true, includeInTotal: true,
        note: tr('Создан при импорте'), sortOrder: 0, createdAt: new Date().toISOString(),
      });
    }
    // Accounts first, so the operations land on them and their balances count.
    addImported(created);
    let imported = 0;
    let skipped = 0;

    txList.forEach((tx, i) => {
      if (existing.has(tx.id)) { skipped++; return; }
      if (!tx.type || !tx.amount || !tx.date) { skipped++; return; }
      addTransaction({
        type: tx.type,
        amount: Number(tx.amount),
        categoryId: tx.categoryId ?? 'other',
        accountId: ids[i].accountId ?? fallback ?? '',
        ...(ids[i].toAccountId ? { toAccountId: ids[i].toAccountId } : {}),
        ...(tx.person ? { person: tx.person } : {}),
        note: tx.note ?? '',
        detail: tx.detail ?? '',
        date: tx.date,
        tags: tx.tags ?? [],
        recurring: tx.recurring ?? 'none',
        photoUri: undefined,
        createdAt: tx.createdAt ?? new Date().toISOString(),
      });
      imported++;
    });
    const made = created.length ? tr('\nСоздано счетов: {length} ({v0})', { length: created.length, v0: created.map(a => a.name).join(', ') }) : '';
    Alert.alert(tr('Импорт завершён'), tr('Импортировано: {imported}\nПропущено (дубли/ошибки): {skipped}{made}', { imported, skipped, made }), [
      { text: 'OK', onPress: () => navigation.goBack() },
    ]);
  };

  /** Opens a .json or .txt file and checks it at once. */
  const handleFile = async () => {
    try {
      const file = await pickTextFile();
      if (!file) return;
      setText(file.text);
      handleParse(file.text);
    } catch (e: any) {
      setError(tr('Не удалось открыть файл: ') + (e?.message ?? String(e)));
    }
  };

  const handleTemplate = async (lang: string) => {
    setLangPick(null);
    setBudgetBusy('template');
    try { await downloadBudgetPlan(lang); }
    catch (e: any) { Alert.alert(tr('Не удалось создать шаблон'), e?.message ?? String(e)); }
    finally { setBudgetBusy(null); }
  };

  const handleBudgetImport = async () => {
    setBudgetBusy('import');
    try {
      const file = await pickExcelFile();
      if (!file) return;
      if (isBudgetPlan(file.bytes)) {
        const parsed = parseBudgetPlan(file.bytes);
        setPlanMode('replace');
        setPlan({ parsed, preview: previewBudgetPlan(parsed) });
        return;
      }
      const rows = parseBudgetRows(readSheet(file.bytes, 'Бюджет'));
      const r = applyBudgetRows(rows);
      const lines = [
        tr('Добавлено: {added}', { added: r.added }), tr('Обновлено: {updated}', { updated: r.updated }), tr('Удалено (лимит 0): {removed}', { removed: r.removed }),
        tr('Без изменений или без лимита: {skipped}', { skipped: r.skipped }),
      ];
      if (r.problems.length) lines.push('', tr('Не загружено:'), ...r.problems.slice(0, 8), r.problems.length > 8 ? tr('…и ещё {v0}', { v0: r.problems.length - 8 }) : '');
      Alert.alert(tr('Бюджет загружен'), lines.join(String.fromCharCode(10)));
    } catch (e: any) {
      Alert.alert(tr('Не удалось загрузить бюджет'), e?.message ?? String(e));
    } finally {
      setBudgetBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{tr('Импорт данных')}</Text>
      </View>

      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <MaterialIcons name="table-chart" size={22} color={colors.success} />
            <Text style={styles.cardTitle}>{tr('Конструктор бюджета в Excel')}</Text>
          </View>
          <Text style={styles.cardText}>
            {tr('Скачайте файл: в нём ваши категории, текущие бюджеты и история за 24 месяца. Составьте план доходов и расходов по месяцам (до года вперёд) — средние и прошлый год подскажут суммы. Сохраните файл и загрузите его сюда: перед применением покажем, что изменится.')}
          </Text>
          <View style={styles.btnRow}>
            <TouchableOpacity style={[styles.btn, styles.btnOutline]} onPress={() => setLangPick(getLang())} disabled={!!budgetBusy}>
              {budgetBusy === 'template' ? <ActivityIndicator color={colors.primary} /> : (
                <Text style={styles.btnOutlineText} numberOfLines={1} adjustsFontSizeToFit>{tr('Скачать файл')}</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={handleBudgetImport} disabled={!!budgetBusy}>
              {budgetBusy === 'import' ? <ActivityIndicator color={colors.white} /> : (
                <Text style={[styles.btnPrimaryText, { textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit>{tr('Загрузить файл')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.subTitle}>{tr('Операции из JSON')}</Text>
        <TouchableOpacity style={[styles.btn, styles.btnOutline, { flex: 0 }]} onPress={handleFile}>
          <MaterialIcons name="upload-file" size={18} color={colors.primary} />
          <Text style={styles.btnOutlineText} numberOfLines={1}>{tr('Выбрать файл (.json или .txt)')}</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>
          {tr('Или вставьте JSON-данные ниже. Если счёта из файла нет в приложении, он будет создан. Поддерживаемые форматы:')}{'\n'}
          {tr('• Массив транзакций:')} {`[{"type":"expense","amount":1000,...}]`}{'\n'}
          {tr('• Резервная копия:')} {`{"transactions":[...],"accounts":[...]}`}
        </Text>

        <TextInput
          style={styles.input}
          value={text}
          onChangeText={v => { setText(v); setPreview(null); setError(''); }}
          placeholder={tr('Вставьте JSON сюда...')}
          placeholderTextColor={colors.textTertiary}
          multiline
          autoCorrect={false}
          autoCapitalize="none"
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {preview && (
          <View style={styles.previewBox}>
            <MaterialIcons name="check-circle" size={20} color={colors.success} />
            <Text style={styles.previewText}>
              {tr('Найдено:')} {preview.transactions?.length ?? 0} {tr('транзакций')}
            </Text>
          </View>
        )}

        <View style={styles.btnRow}>
          <TouchableOpacity
            style={[styles.btn, styles.btnSecondary]}
            onPress={() => handleParse()}
            disabled={text.trim().length < 2}
          >
            <Text style={styles.btnSecondaryText}>{tr('Проверить')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, styles.btnPrimary, !preview && styles.btnDisabled]}
            onPress={handleImport}
            disabled={!preview}
          >
            <Text style={styles.btnPrimaryText}>{tr('Импортировать')}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAwareScrollView>

      <Modal visible={!!langPick} transparent animationType="fade" onRequestClose={() => setLangPick(null)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{tr('Язык файла')}</Text>
            <Text style={styles.cardText}>{tr('На этом языке будут листы, подсказки и гайд. Загрузить обратно можно файл на любом языке.')}</Text>
            {LANGUAGES.map(l => (
              <TouchableOpacity key={l.value} style={styles.modeRow} onPress={() => setLangPick(l.value)} activeOpacity={0.7}>
                <MaterialIcons name={langPick === l.value ? 'radio-button-checked' : 'radio-button-unchecked'} size={22} color={langPick === l.value ? colors.primary : colors.textTertiary} />
                <Text style={styles.modeTitle}>{l.label}</Text>
              </TouchableOpacity>
            ))}
            <View style={styles.btnRow}>
              <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => setLangPick(null)}>
                <Text style={styles.btnSecondaryText}>{tr('Отмена')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={() => langPick && handleTemplate(langPick)}>
                <Text style={styles.btnPrimaryText}>{tr('Скачать')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!plan} transparent animationType="fade" onRequestClose={() => setPlan(null)}>
        <View style={styles.overlay}>
          {plan && (() => {
            const p = plan.preview;
            const inc = p.income.reduce((s, v) => s + v, 0);
            const exp = p.expense.reduce((s, v) => s + v, 0);
            const n = p.months.length || 1;
            return (
              <View style={styles.sheet}>
                <Text style={styles.sheetTitle}>{tr('Загрузить бюджет?')}</Text>
                <Text style={styles.cardText}>
                  {p.months.length > 1 ? `${monthTitle(p.months[0])} — ${monthTitle(p.months[p.months.length - 1])}` : monthTitle(p.months[0])}
                  {' · '}{tr('{v0} мес.', { v0: p.months.length })}
                </Text>
                <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: spacing.sm }}>
                  <View style={styles.planRow}><Text style={styles.planLabel}>{tr('Доходы в месяц')}</Text><Text style={[styles.planValue, { color: colors.income }]}>{money(inc / n)}</Text></View>
                  <View style={styles.planRow}><Text style={styles.planLabel}>{tr('Расходы в месяц')}</Text><Text style={[styles.planValue, { color: colors.expense }]}>{money(exp / n)}</Text></View>
                  {p.mandatory > 0 && <View style={styles.planRow}><Text style={styles.planLabel}>{tr('в т. ч. обязательные')}</Text><Text style={styles.planValue}>{money(p.mandatory / n)}</Text></View>}
                  <View style={styles.planRow}><Text style={styles.planLabel}>{tr('Остаётся в месяц')}</Text><Text style={[styles.planValue, { color: inc - exp >= 0 ? colors.success : colors.expense }]}>{money((inc - exp) / n)}</Text></View>
                  <View style={styles.planDivider} />
                  <Text style={styles.cardText}>{tr('Категорий с планом: {v0}, из них уже с бюджетом: {v1}', { v0: p.lines, v1: p.updates })}</Text>
                  {!!plan.parsed.currency && (
                    <Text style={styles.cardText}>{tr('План составлен в {v0}: суммы пересчитаны в {v1} по курсу из файла.', { v0: plan.parsed.currency, v1: settings.currency })}</Text>
                  )}
                  {p.newCategories.length > 0 && (
                    <Text style={styles.cardText}>{tr('Будут созданы категории: {v0}', { v0: p.newCategories.join(', ') })}</Text>
                  )}
                  {p.problems.map((t, i) => <Text key={i} style={[styles.cardText, { color: colors.warning }]}>{t}</Text>)}
                  <View style={styles.planDivider} />
                  {([
                    ['replace', tr('Заменить план на эти месяцы'), tr('Бюджеты категорий из файла получат суммы по месяцам; другие месяцы не меняются.')],
                    ['onlyNew', tr('Только категории без бюджета'), tr('Существующие бюджеты останутся как есть.')],
                  ] as [PlanApplyMode, string, string][]).map(([m, title, sub]) => (
                    <TouchableOpacity key={m} style={styles.modeRow} onPress={() => setPlanMode(m)} activeOpacity={0.7}>
                      <MaterialIcons name={planMode === m ? 'radio-button-checked' : 'radio-button-unchecked'} size={22} color={planMode === m ? colors.primary : colors.textTertiary} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.modeTitle}>{title}</Text>
                        <Text style={styles.modeSub}>{sub}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <View style={styles.btnRow}>
                  <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => setPlan(null)}>
                    <Text style={styles.btnSecondaryText}>{tr('Отмена')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.btn, styles.btnPrimary, !p.lines && styles.btnDisabled]} onPress={applyPlan} disabled={!p.lines}>
                    <Text style={styles.btnPrimaryText}>{tr('Применить')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })()}
        </View>
      </Modal>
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
  hint: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20, backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md },
  input: {
    backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md,
    color: colors.text, fontSize: fontSize.sm, minHeight: 200,
    textAlignVertical: 'top', fontFamily: 'monospace',
  },
  error: { color: colors.expense, fontSize: fontSize.sm },
  previewBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: `${colors.success}18`, borderRadius: radius.md, padding: spacing.md },
  previewText: { fontSize: fontSize.md, color: colors.success, fontWeight: '600' },
  btnRow: { flexDirection: 'row', gap: spacing.md },
  btn: { flex: 1, flexDirection: 'row', gap: spacing.xs, minHeight: 48, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  btnOutline: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: 'transparent' },
  btnOutlineText: { color: colors.primary, fontWeight: '600', fontSize: fontSize.md, textAlign: 'center' },
  btnSecondary: { backgroundColor: colors.card },
  btnSecondaryText: { color: colors.text, fontWeight: '600', fontSize: fontSize.md },
  btnPrimary: { backgroundColor: colors.primary },
  btnPrimaryText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
  btnDisabled: { opacity: 0.4 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, gap: spacing.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardTitle: { fontSize: fontSize.md, fontWeight: '700', color: colors.text },
  cardText: { fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 20 },
  subTitle: { ...T.sectionHeader, color: colors.textSecondary, marginTop: spacing.md },
  overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', padding: spacing.lg },
  sheet: { backgroundColor: colors.bg, borderRadius: radius.xl, padding: spacing.lg, gap: spacing.md },
  sheetTitle: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
  planRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  planLabel: { fontSize: fontSize.md, color: colors.textSecondary },
  planValue: { fontSize: fontSize.md, fontWeight: '700', color: colors.text },
  planDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.xs },
  modeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingVertical: spacing.xs },
  modeTitle: { fontSize: fontSize.md, fontWeight: '600', color: colors.text },
  modeSub: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
});
}
