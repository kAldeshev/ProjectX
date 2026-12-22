import React, { useMemo, useState } from 'react';
import { View, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Modal, Platform, TextInput } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { padBottom } from '../utils/insets';
import { track, trackAdd } from '../utils/usage';
import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { getCategoryById, getExpenseCategories } from '../data/categories';
import { CategoryIcon } from '../components/CategoryIcon';
import { DatePicker } from '../components/DatePicker';
import { SettingsHeader } from '../components/SettingsList';
import { Alert } from '../components/AppAlert';
import { aiOptionsFrom, parseReceiptWithAI, ReceiptItem } from '../utils/voiceParser';
import { formatAmount } from '../utils/formatters';
import { haptic } from '../utils/haptics';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { tr, localeTag } from '../i18n';

type Nav = NativeStackNavigationProp<RootStackParamList>;
const NONE = '__none__';
// Bigger photos are refused by the AI services; a receipt reads well far below this.
const MAX_BASE64 = 6_500_000;

/** A photo of a receipt becomes expenses: one per category, or one for the whole receipt. */
export function ReceiptScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'Receipt'>>();
  const settings = useSettingsStore(s => s.settings);
  const accounts = useAccountsStore(s => s.accounts);
  const addTransaction = useTransactionsStore(s => s.add);
  const ai = aiOptionsFrom(settings);

  const categories = useMemo(() => getExpenseCategories(), []);
  const assetAccounts = accounts.filter(a => a.assetType === 'asset');
  const startAccount = route.params?.accountId ?? accounts.find(a => a.isDefault)?.id ?? assetAccounts[0]?.id ?? accounts[0]?.id ?? '';

  const [phase, setPhase] = useState<'pick' | 'reading' | 'review'>('pick');
  const [photoUri, setPhotoUri] = useState<string>();
  const [store, setStore] = useState('');
  const [date, setDate] = useState(new Date());
  const [total, setTotal] = useState<number | null>(null);
  const [items, setItems] = useState<ReceiptItem[]>([]);
  const [accountId, setAccountId] = useState(startAccount);
  const [single, setSingle] = useState(false);
  const [singleCat, setSingleCat] = useState<string | null>(null);
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const money = (n: number) => formatAmount(n, settings);

  const read = async (fromCamera: boolean) => {
    if (!ai) return;
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) { Alert.alert(tr('Нет доступа к камере'), tr('Разрешите камеру для MoneyDaily в настройках телефона.')); return; }
    }
    const opts: ImagePicker.ImagePickerOptions = { quality: 0.5, base64: true, mediaTypes: ['images'] };
    const res = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets?.[0];
    if (!asset?.base64) return;
    if (asset.base64.length > MAX_BASE64) {
      Alert.alert(tr('Фото слишком большое'), tr('Сфотографируйте чек ближе или выберите снимок меньшего размера.'));
      return;
    }
    setPhotoUri(asset.uri);
    setPhase('reading');
    try {
      const mime = asset.mimeType && /^image\/(jpeg|png|webp|gif)$/.test(asset.mimeType) ? asset.mimeType : 'image/jpeg';
      track('ai_receipt');
      const r = await parseReceiptWithAI({ base64: asset.base64, mime }, ai, categories.map(c => ({ id: c.id, name: c.name })));
      if (r.items.length === 0) {
        Alert.alert(tr('Чек не распознан'), tr('Не удалось прочитать покупки. Сфотографируйте чек ровно, целиком и при хорошем свете.'));
        setPhase('pick');
        return;
      }
      setStore(r.store);
      setTotal(r.total);
      setItems(r.items);
      if (r.date) {
        const [y, m, d] = r.date.split('-').map(Number);
        const parsed = new Date(y, m - 1, d, 12);
        // A date in the future or years back is a misread: keep today.
        if (parsed <= new Date() && parsed.getFullYear() >= new Date().getFullYear() - 1) setDate(parsed);
      }
      haptic.success();
      setPhase('review');
    } catch (e: any) {
      Alert.alert(tr('Не удалось разобрать чек'), String(e?.message ?? e));
      setPhase('pick');
    }
  };

  // Purchases grouped by category, the largest first.
  const groups = useMemo(() => {
    const map = new Map<string, { categoryId: string; items: { item: ReceiptItem; index: number }[]; sum: number }>();
    items.forEach((item, index) => {
      const key = item.categoryId ?? NONE;
      const g = map.get(key) ?? { categoryId: key, items: [], sum: 0 };
      g.items.push({ item, index });
      g.sum += item.amount;
      map.set(key, g);
    });
    return [...map.values()].sort((a, b) => b.sum - a.sum);
  }, [items]);
  const itemsSum = items.reduce((s, i) => s + i.amount, 0);
  const round = (n: number) => Math.round(n * 100) / 100;
  const fallbackCategory = categories.find(c => /проч|друг/i.test(c.name))?.id ?? categories[0]?.id ?? '';

  // «Одной операцией»: the category the user picked, else that of the largest group.
  const singleCategory = singleCat ?? groups.find(g => g.categoryId !== NONE)?.categoryId ?? fallbackCategory;

  const save = () => {
    if (!accountId) { Alert.alert(tr('Выберите счёт')); return; }
    const note = store || tr('Чек');
    const base = { type: 'expense' as const, accountId, date: date.toISOString(), tags: [], recurring: 'none' as const, photoUri, createdAt: new Date().toISOString() };
    const detailOf = (list: ReceiptItem[]) => list.map(i => `${i.name} — ${money(i.amount)}`).join('\n');
    if (single) {
      addTransaction({ ...base, amount: round(itemsSum), categoryId: singleCategory, note, detail: detailOf(items) });
      trackAdd('receipt');
    } else {
      trackAdd('receipt', groups.length);
      for (const g of groups) {
        addTransaction({
          ...base,
          amount: round(g.sum),
          categoryId: g.categoryId === NONE ? fallbackCategory : g.categoryId,
          note,
          detail: detailOf(g.items.map(x => x.item)),
        });
      }
    }
    haptic.success();
    navigation.goBack();
  };

  if (!ai) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <SettingsHeader title={tr('Чек по фото')} colors={colors} />
        <View style={styles.center}>
          <MaterialIcons name="receipt-long" size={56} color={colors.textTertiary} />
          <Text style={styles.centerTitle}>{tr('ИИ не подключён')}</Text>
          <Text style={styles.centerText}>{tr('Чек читает ИИ. Подключите бесплатный вариант или укажите свой ключ и модель, которая понимает изображения.')}</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.navigate('ConnectAI')}>
            <Text style={styles.primaryBtnText}>{tr('Подключить бесплатно')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('AiSettings')} hitSlop={8}>
            <Text style={{ ...T.subhead, color: colors.primary }}>{tr('У меня есть свой ключ')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Чек по фото')} colors={colors} />

      {phase === 'pick' && (
        <View style={styles.center}>
          <MaterialIcons name="receipt-long" size={64} color={colors.primary} />
          <Text style={styles.centerText}>
            {tr('Сфотографируйте чек целиком. Покупки разложатся по категориям, а вы проверите их перед сохранением.')}
          </Text>
          {Platform.OS !== 'web' && (
            <TouchableOpacity style={styles.primaryBtn} onPress={() => read(true)}>
              <Text style={styles.primaryBtnText}>{tr('Сфотографировать')}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => read(false)}>
            <Text style={styles.secondaryBtnText}>{tr('Выбрать фото')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {phase === 'reading' && (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.centerText}>{tr('Читаю чек…')}</Text>
        </View>
      )}

      {phase === 'review' && (
        <>
          <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md }}>
            <View style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.label}>{tr('Магазин')}</Text>
                <TextInput style={styles.inlineInput} value={store} onChangeText={setStore} placeholder={tr('Чек')} placeholderTextColor={colors.textTertiary} />
              </View>
              <TouchableOpacity style={styles.row} onPress={() => setDateOpen(true)}>
                <Text style={styles.label}>{tr('Дата')}</Text>
                <Text style={styles.value}>{date.toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' })}</Text>
              </TouchableOpacity>
              <View style={[styles.row, { borderBottomWidth: 0 }]}>
                <Text style={styles.label}>{tr('Сумма покупок')}</Text>
                <Text style={[styles.value, { fontWeight: '700' }]}>{money(itemsSum)}</Text>
              </View>
              {total !== null && Math.abs(total - itemsSum) >= 1 && (
                <Text style={styles.warn}>{tr('Итог в чеке —')} {money(total)}{tr('. Проверьте позиции: разница')} {money(Math.abs(total - itemsSum))}.</Text>
              )}
            </View>

            <View>
              <Text style={styles.section}>{tr('СЧЁТ')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
                {(assetAccounts.length ? assetAccounts : accounts).map(a => (
                  <TouchableOpacity key={a.id} style={[styles.chip, accountId === a.id && styles.chipActive]} onPress={() => setAccountId(a.id)}>
                    <Text style={[styles.chipText, accountId === a.id && styles.chipTextActive]}>{a.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            <View style={styles.modeRow}>
              <TouchableOpacity style={[styles.mode, !single && styles.modeActive]} onPress={() => setSingle(false)}>
                <Text style={[styles.modeText, !single && styles.modeTextActive]}>{tr('По категориям (')}{groups.length})</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.mode, single && styles.modeActive]} onPress={() => setSingle(true)}>
                <Text style={[styles.modeText, single && styles.modeTextActive]}>{tr('Одной операцией')}</Text>
              </TouchableOpacity>
            </View>

            {single && (
              <View>
                <Text style={styles.section}>{tr('КАТЕГОРИЯ')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
                  {categories.map(c => {
                    const on = singleCategory === c.id;
                    return (
                      <TouchableOpacity key={c.id} style={[styles.chip, styles.catChoice, on && styles.chipActive]} onPress={() => setSingleCat(c.id)}
                        accessibilityRole="button" accessibilityState={{ selected: on }}>
                        <MaterialIcons name={c.icon as any} size={16} color={on ? colors.white : c.color} />
                        <Text style={[styles.chipText, on && styles.chipTextActive]}>{c.name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {groups.map(g => {
              const cat = g.categoryId === NONE ? undefined : getCategoryById(g.categoryId);
              return (
                <View key={g.categoryId} style={styles.card}>
                  <View style={styles.groupHead}>
                    <CategoryIcon icon={cat?.icon ?? 'help-outline'} color={cat?.color ?? colors.textTertiary} size="sm" />
                    <Text style={styles.groupName}>{cat?.name ?? tr('Без категории')}</Text>
                    <Text style={styles.groupSum}>{money(g.sum)}</Text>
                  </View>
                  {g.items.map(({ item, index }) => (
                    <TouchableOpacity key={index} style={styles.itemRow} onPress={() => setEditIndex(index)}>
                      <Text style={styles.itemName} numberOfLines={2}>{item.name}</Text>
                      <Text style={styles.itemAmount}>{money(item.amount)}</Text>
                      <MaterialIcons name="edit" size={16} color={colors.textTertiary} />
                    </TouchableOpacity>
                  ))}
                </View>
              );
            })}
            <Text style={styles.hint}>{tr('Нажмите на позицию, чтобы сменить категорию, сумму или убрать её.')}</Text>
          </KeyboardAwareScrollView>

          <TouchableOpacity style={[styles.saveBtn]} onPress={save}>
            <Text style={styles.primaryBtnText}>
              {single || groups.length === 1 ? tr('Сохранить {v0}', { v0: money(itemsSum) }) : tr('Сохранить {length} операции на {v0}', { length: groups.length, v0: money(itemsSum) })}
            </Text>
          </TouchableOpacity>
        </>
      )}

      {editIndex !== null && items[editIndex] && (
        <ItemEditor
          item={items[editIndex]}
          categories={categories}
          styles={styles}
          colors={colors}
          onClose={() => setEditIndex(null)}
          onSave={next => { setItems(items.map((it, i) => (i === editIndex ? next : it))); setEditIndex(null); }}
          onDelete={() => { setItems(items.filter((_, i) => i !== editIndex)); setEditIndex(null); }}
        />
      )}
      {dateOpen && <DatePicker value={date} onClose={d => { setDateOpen(false); if (d) setDate(d); }} />}
    </SafeAreaView>
  );
}

function ItemEditor({ item, categories, styles, colors, onClose, onSave, onDelete }: {
  item: ReceiptItem;
  categories: { id: string; name: string; icon: string; color: string }[];
  styles: ReturnType<typeof makeStyles>;
  colors: ColorPalette;
  onClose: () => void;
  onSave: (item: ReceiptItem) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(String(item.amount));
  const [categoryId, setCategoryId] = useState(item.categoryId);
  const insets = useSafeAreaInsets();
  const value = parseFloat(amount.replace(/\s/g, '').replace(',', '.'));
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <View style={[styles.sheet, padBottom(styles.sheet, insets.bottom)]} onStartShouldSetResponder={() => true}>
          <TextInput style={styles.sheetInput} value={name} onChangeText={setName} placeholder={tr('Название')} placeholderTextColor={colors.textTertiary} />
          <TextInput style={styles.sheetInput} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={tr('Сумма')} placeholderTextColor={colors.textTertiary} />
          <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={styles.catGrid}>
            {categories.map(c => (
              <TouchableOpacity key={c.id} style={[styles.catChip, categoryId === c.id && { borderColor: c.color, backgroundColor: colors.card }]} onPress={() => setCategoryId(c.id)}>
                <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                <Text style={styles.catName} numberOfLines={1}>{c.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={styles.sheetButtons}>
            <TouchableOpacity style={styles.secondaryBtn} onPress={onDelete}>
              <Text style={[styles.secondaryBtnText, { color: colors.expense }]}>{tr('Убрать')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.primaryBtn, !(value > 0) && { opacity: 0.4 }]} disabled={!(value > 0)}
              onPress={() => onSave({ name: name.trim() || item.name, amount: value, categoryId })}>
              <Text style={styles.primaryBtnText}>{tr('Готово')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
    centerTitle: { ...T.headline, color: colors.text },
    centerText: { ...T.subhead, color: colors.textSecondary, textAlign: 'center' },
    primaryBtn: { backgroundColor: colors.primary, borderRadius: radius.round, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm + 4, alignItems: 'center' },
    primaryBtnText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
    secondaryBtn: { borderRadius: radius.round, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm + 4, backgroundColor: colors.card, alignItems: 'center' },
    secondaryBtnText: { color: colors.primary, fontWeight: '600', fontSize: fontSize.md },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: spacing.md },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, gap: spacing.md },
    label: { ...T.subhead, color: colors.textSecondary },
    value: { ...T.subhead, color: colors.text, fontVariant: ['tabular-nums'] },
    inlineInput: { flex: 1, textAlign: 'right', color: colors.text, fontSize: fontSize.md, padding: 0 },
    warn: { ...T.footnote, color: colors.warning, paddingBottom: spacing.sm },
    section: { ...T.sectionHeader, color: colors.textSecondary, marginBottom: spacing.sm },
    chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.round, backgroundColor: colors.card },
    chipActive: { backgroundColor: colors.primary },
    catChoice: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    chipText: { ...T.subhead, color: colors.text },
    chipTextActive: { color: colors.white, fontWeight: '600' },
    modeRow: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.round, padding: 3 },
    mode: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: radius.round },
    modeActive: { backgroundColor: colors.primary },
    modeText: { ...T.subhead, color: colors.text },
    modeTextActive: { color: colors.white, fontWeight: '600' },
    groupHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm + 2 },
    groupName: { flex: 1, ...T.headline, color: colors.text },
    groupSum: { ...T.headline, color: colors.text, fontVariant: ['tabular-nums'] },
    itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    itemName: { flex: 1, ...T.subhead, color: colors.text },
    itemAmount: { ...T.subhead, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
    hint: { ...T.footnote, color: colors.textTertiary, textAlign: 'center' },
    saveBtn: { margin: spacing.md, backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.md, alignItems: 'center' },
    overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg, gap: spacing.sm },
    sheetInput: { backgroundColor: colors.cardAlt, color: colors.text, fontSize: fontSize.md, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 10 },
    catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingVertical: spacing.sm },
    catChip: { width: '31%', alignItems: 'center', gap: 4, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1.5, borderColor: 'transparent' },
    catName: { fontSize: fontSize.xs, color: colors.text },
    sheetButtons: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  });
}
