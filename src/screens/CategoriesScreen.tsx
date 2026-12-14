import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, TextInput, StyleSheet, Modal } from 'react-native';
import { Text } from '../components/AppText';
import { Alert } from '../components/AppAlert';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useCategoriesStore } from '../store/useCategoriesStore';
import {
  DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES, getCategoryById,
  isBuiltinCategory, getBuiltinCategory, getBuiltinCategories, getUserCategories, keepPickedColor,
} from '../data/categories';
import { fontSize, spacing, radius, type as T } from '../theme';
import { sheetWidth } from '../theme/layout';
import { ParentCategoryList } from '../components/ParentCategoryList';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { tr } from '../i18n';
import { Category } from '../types';
import { useSettingsStore } from '../store/useSettingsStore';
import { formatAmount } from '../utils/formatters';

const PRESET_COLORS = [
  '#DA7E7E', '#D69573', '#CBB24D', '#8BB859', '#65B872',
  '#39B5C5', '#5C98C8', '#8980D3', '#C15B7E', '#9F53AC',
  '#D0785C', '#8A7168', '#95959F', '#64B7B0', '#D3667C',
];

/** «Свой цвет»: 12 hues from red round to pink, each in five shades from light to dark. */
const hslHex = (h: number, s: number, l: number) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
};
const PALETTE = [0.78, 0.66, 0.54, 0.42, 0.3].flatMap(l =>
  Array.from({ length: 12 }, (_, i) => hslHex(i * 30, 0.62, l)));
const GREYS = Array.from({ length: 12 }, (_, i) => hslHex(0, 0, 0.92 - i * 0.075));
const PALETTE_ROWS = Array.from({ length: 6 }, (_, r) => [...PALETTE, ...GREYS].slice(r * 12, r * 12 + 12));
const isHex = (s: string) => /^#[0-9A-F]{6}$/i.test(s);

const PRESET_ICONS = [
  'star', 'favorite', 'local-cafe', 'sports-esports', 'music-note',
  'directions-bike', 'flight', 'hotel', 'local-taxi', 'build',
  'work', 'beach-access', 'child-care', 'eco', 'emoji-events',
];

const ALL_DEFAULT = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];

export function CategoriesScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation();
  const { customCategories, add, remove, update } = useCategoriesStore();
  const settings = useSettingsStore(s => s.settings);
  const [modalVisible, setModalVisible] = useState(false);
  const [editCat, setEditCat] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [color, setColor] = useState(PRESET_COLORS[0]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState('');
  const [icon, setIcon] = useState(PRESET_ICONS[0]);
  const [parentId, setParentId] = useState<string | undefined>(undefined);
  // A mandatory monthly payment: the amount and the day are required with the mark.
  const [mandatory, setMandatory] = useState(false);
  const [mAmountStr, setMAmountStr] = useState('');
  const [mDayStr, setMDayStr] = useState('');
  const route = useRoute();
  const editId = (route.params as { editId?: string } | undefined)?.editId;

  const openAdd = () => {
    setEditCat(null);
    setName('');
    setType('expense');
    setColor(PRESET_COLORS[0]);
    setIcon(PRESET_ICONS[0]);
    setParentId(undefined);
    setMandatory(false);
    setMAmountStr('');
    setMDayStr('');
    setPaletteOpen(false);
    setModalVisible(true);
  };

  const openEdit = (cat: Category) => {
    setEditCat(cat);
    setName(cat.name);
    setType(cat.type as any);
    setColor(cat.color);
    setIcon(cat.icon);
    setParentId(cat.parentId);
    setMandatory(!!cat.mandatory);
    setMAmountStr(cat.mandatoryAmount ? String(cat.mandatoryAmount) : '');
    setMDayStr(cat.mandatoryDay ? String(cat.mandatoryDay) : '');
    setPaletteOpen(false);
    setModalVisible(true);
  };

  // Opened from «Бюджет / Лимит» to edit one category's mandatory payment.
  useEffect(() => {
    const cat = editId ? getCategoryById(editId) : undefined;
    if (cat) openEdit(cat);
  }, [editId]);

  const editingBuiltin = !!editCat && isBuiltinCategory(editCat.id);

  const handleSave = () => {
    if (!name.trim()) return Alert.alert('', tr('Введите название'));
    const effectiveType = editingBuiltin ? editCat!.type as 'expense' | 'income'
      : parentId ? (getCategoryById(parentId)?.type ?? type) as 'expense' | 'income' : type;
    const isMandatory = mandatory && effectiveType === 'expense';
    const mAmount = parseFloat(mAmountStr.replace(/\s/g, '').replace(',', '.'));
    const mDay = parseInt(mDayStr, 10);
    if (isMandatory && !(mAmount > 0)) return Alert.alert(tr('Обязательный платёж'), tr('Укажите сумму платежа (можно примерную)'));
    if (isMandatory && !(mDay >= 1 && mDay <= 31)) return Alert.alert(tr('Обязательный платёж'), tr('Укажите день оплаты — число от 1 до 31'));
    const savedColor = keepPickedColor(color);
    const pay = {
      mandatory: isMandatory || undefined,
      mandatoryAmount: isMandatory ? mAmount : undefined,
      mandatoryDay: isMandatory ? mDay : undefined,
    };
    if (editCat && editingBuiltin) {
      // Built-in categories stay top-level and keep their type.
      update(editCat.id, { name: name.trim(), color: savedColor, icon, ...pay });
      setModalVisible(false);
      return;
    }
    if (editCat) {
      update(editCat.id, { name: name.trim(), color: savedColor, icon, type: effectiveType, parentId, ...pay });
    } else {
      add({ name: name.trim(), type: effectiveType, icon, color: savedColor, parentId, ...pay });
    }
    setModalVisible(false);
  };

  const handleDelete = (cat: Category) => {
    // Also remove subcategories of this category
    const subs = customCategories.filter(c => c.parentId === cat.id && !isBuiltinCategory(c.id));
    const builtin = isBuiltinCategory(cat.id);
    const what = subs.length > 0 ? tr('{name} (и {length} подкатегории)', { name: cat.name, length: subs.length }) : cat.name;
    Alert.alert(tr('Удалить категорию?'), tr('{what}\n\nУже внесённые операции останутся с этой категорией.', { what }), [
      { text: tr('Отмена'), style: 'cancel' },
      {
        text: tr('Удалить'), style: 'destructive', onPress: () => {
          // A built-in category is only hidden, so it can be restored and old operations keep its name.
          if (builtin) update(cat.id, { hidden: true }); else remove(cat.id);
          subs.forEach(s => remove(s.id));
        },
      },
    ]);
  };

  const userCategories = getUserCategories(customCategories);
  const builtinExpense = getBuiltinCategories('expense', customCategories);
  const builtinIncome = getBuiltinCategories('income', customCategories);
  const hiddenBuiltin = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES]
    .map(c => getBuiltinCategory(c.id, customCategories)!)
    .filter(c => c.hidden);

  // Build grouped structure for custom categories
  const customParents = userCategories.filter(c => !c.parentId);
  const customSubMap = new Map<string, Category[]>();
  for (const c of userCategories) {
    if (c.parentId) {
      const existing = customSubMap.get(c.parentId) ?? [];
      customSubMap.set(c.parentId, [...existing, c]);
    }
  }

  // Also find custom subcategories of default categories
  const defaultSubMap = new Map<string, Category[]>();
  for (const c of userCategories) {
    if (c.parentId && ALL_DEFAULT.find(d => d.id === c.parentId)) {
      const existing = defaultSubMap.get(c.parentId) ?? [];
      defaultSubMap.set(c.parentId, [...existing, c]);
    }
  }

  const renderCat = (cat: Category, indent = false) => (
    <TouchableOpacity
      key={cat.id}
      style={[styles.catRow, indent && styles.catRowIndent]}
      onPress={() => openEdit(cat)}
      activeOpacity={0.7}
    >
      {indent && <View style={styles.indentLine} />}
      <View style={[styles.catIcon, { backgroundColor: `${cat.color}22` }, indent && styles.catIconSmall]}>
        <MaterialIcons name={cat.icon as any} size={indent ? 18 : 22} color={cat.color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.catName, indent && styles.catNameSub]}>{cat.name}</Text>
        {cat.mandatory && cat.type === 'expense' && (
          <Text style={styles.mandatoryNote}>{tr('Обязательный · {v0} до {d}-го', { v0: formatAmount(cat.mandatoryAmount ?? 0, settings), d: cat.mandatoryDay ?? 31 })}</Text>
        )}
      </View>
      <MaterialIcons name="edit" size={18} color={colors.textTertiary} />
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Удалить')} hitSlop={8} onPress={() => handleDelete(cat)} style={styles.deleteBtn}>
        <MaterialIcons name="delete-outline" size={20} color={colors.textTertiary} />
      </TouchableOpacity>
    </TouchableOpacity>
  );

  // Available parent categories for the picker (all non-subcategory cats of the same type)
  const availableParents = [
    ...getBuiltinCategories(type, customCategories),
    ...customParents.filter(c => c.type === type),
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Назад')} hitSlop={8} onPress={() => navigation.goBack()} style={styles.backBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{tr('Категории')}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Добавить')} hitSlop={8} onPress={openAdd} style={styles.addBtn}>
          <MaterialIcons name="add" size={22} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        {customParents.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>{tr('Мои категории')}</Text>
            {customParents.map(c => (
              <React.Fragment key={c.id}>
                {renderCat(c)}
                {(customSubMap.get(c.id) ?? []).map(sub => renderCat(sub, true))}
              </React.Fragment>
            ))}
          </>
        )}
        <Text style={styles.sectionTitle}>{tr('Расходы')}</Text>
        {builtinExpense.map(c => (
          <React.Fragment key={c.id}>
            {renderCat(c)}
            {(defaultSubMap.get(c.id) ?? []).map(sub => renderCat(sub, true))}
          </React.Fragment>
        ))}
        <Text style={styles.sectionTitle}>{tr('Доходы')}</Text>
        {builtinIncome.map(c => (
          <React.Fragment key={c.id}>
            {renderCat(c)}
            {(defaultSubMap.get(c.id) ?? []).map(sub => renderCat(sub, true))}
          </React.Fragment>
        ))}
        {hiddenBuiltin.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>{tr('Удалённые стандартные')}</Text>
            {hiddenBuiltin.map(c => (
              <View key={c.id} style={styles.catRow}>
                <View style={[styles.catIcon, { backgroundColor: `${c.color}22`, opacity: 0.5 }]}>
                  <MaterialIcons name={c.icon as any} size={22} color={c.color} />
                </View>
                <Text style={[styles.catName, { color: colors.textTertiary }]}>{c.name}</Text>
                <TouchableOpacity onPress={() => update(c.id, { hidden: false })} style={styles.restoreBtn}>
                  <MaterialIcons name="restore" size={18} color={colors.primary} />
                  <Text style={styles.restoreText}>{tr('Вернуть')}</Text>
                </TouchableOpacity>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <Modal visible={modalVisible} transparent animationType="fade" onRequestClose={() => setModalVisible(false)}>
        {/* At the top of the screen with the buttons first: the keyboard opens below and never covers them. */}
        <View style={styles.topWrap}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setModalVisible(false)} />
          <View style={styles.topSheet}>
          <View style={styles.sheetHeader}>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalVisible(false)}>
              <Text style={styles.cancelBtnText}>{tr('Отмена')}</Text>
            </TouchableOpacity>
            <Text style={styles.sheetHeaderTitle} numberOfLines={1}>{editCat ? tr('Редактировать') : tr('Новая категория')}</Text>
            <TouchableOpacity style={[styles.createBtn, !name.trim() && { backgroundColor: colors.cardAlt }]} onPress={handleSave} disabled={!name.trim()}>
              <Text style={[styles.createBtnText, !name.trim() && { color: colors.textTertiary }]}>{editCat ? tr('Сохранить') : tr('Создать')}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

          <TextInput
            style={styles.nameInput}
            value={name}
            onChangeText={setName}
            placeholder={tr('Название')}
            placeholderTextColor={colors.textTertiary}
            autoFocus
          />

          {!parentId && !editingBuiltin && (
            <View style={styles.typeRow}>
              {(['expense', 'income'] as const).map(t => (
                <TouchableOpacity
                  key={t}
                  style={[styles.typeBtn, type === t && styles.typeBtnActive]}
                  onPress={() => setType(t)}
                >
                  <Text style={[styles.typeBtnText, type === t && styles.typeBtnTextActive]}>
                    {t === 'expense' ? tr('Расход') : tr('Доход')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {!editingBuiltin && <Text style={styles.sheetLabel}>{tr('Родительская категория (если подкатегория)')}</Text>}
          {!editingBuiltin && (
            <View style={styles.parentScroll}>
              <ParentCategoryList parents={availableParents.filter(p => p.id !== editCat?.id)} value={parentId} onChange={setParentId} />
            </View>
          )}

          {(editingBuiltin ? editCat!.type : parentId ? getCategoryById(parentId)?.type : type) === 'expense' && (
            <View style={styles.mandatoryBox}>
              <TouchableOpacity style={styles.mandatoryRow} onPress={() => setMandatory(v => !v)} activeOpacity={0.7}
                accessibilityRole="switch" accessibilityState={{ checked: mandatory }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.mandatoryTitle}>{tr('Обязательный платёж')}</Text>
                  <Text style={styles.mandatoryDesc}>{tr('Аренда, кредит, связь — платёж каждый месяц. Резервируется в лимите и учитывается в «Свободно до дохода» и прогнозе.')}</Text>
                </View>
                <View style={[styles.toggle, mandatory && { backgroundColor: colors.primary }]}>
                  <View style={[styles.toggleThumb, mandatory && styles.toggleThumbOn]} />
                </View>
              </TouchableOpacity>
              {mandatory && (
                <>
                  <View style={styles.mandatoryFields}>
                    <View style={{ flex: 2 }}>
                      <Text style={styles.sheetLabel}>{tr('Сумма в месяц')}</Text>
                      <TextInput style={styles.smallInput} value={mAmountStr} onChangeText={setMAmountStr} keyboardType="decimal-pad"
                        placeholder="0" placeholderTextColor={colors.textTertiary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.sheetLabel}>{tr('День оплаты')}</Text>
                      <TextInput style={styles.smallInput} value={mDayStr} onChangeText={v => setMDayStr(v.replace(/[^0-9]/g, '').slice(0, 2))}
                        keyboardType="number-pad" placeholder="1–31" placeholderTextColor={colors.textTertiary} />
                    </View>
                  </View>
                  <Text style={styles.mandatoryDesc}>{tr('Можно примерно. Пока в этом месяце нет операций по категории, прогноз берёт эту сумму и день; после оплаты — фактическую сумму. Оплату записывайте именно в эту категорию.')}</Text>
                </>
              )}
            </View>
          )}

          <Text style={styles.sheetLabel}>{tr('Цвет')}</Text>
          <View style={styles.colorGrid}>
            {(PRESET_COLORS.some(c => c.toUpperCase() === color.toUpperCase()) ? PRESET_COLORS : [color, ...PRESET_COLORS]).map(c => (
              <TouchableOpacity key={c} style={[styles.colorDot, { backgroundColor: c }, color.toUpperCase() === c.toUpperCase() && styles.colorDotActive]} onPress={() => setColor(c)} />
            ))}
            <TouchableOpacity style={[styles.colorDot, styles.colorMore]} onPress={() => { setHexDraft(color); setPaletteOpen(v => !v); }}
              accessibilityRole="button" accessibilityLabel={tr('Свой цвет')}>
              <MaterialIcons name={paletteOpen ? 'expand-less' : 'palette'} size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          {paletteOpen && (
            <View style={styles.palette}>
              <Text style={styles.paletteTitle}>{tr('Свой цвет')}</Text>
              {PALETTE_ROWS.map((row, r) => (
                <View key={r} style={styles.paletteRow}>
                  {row.map(c => (
                    <TouchableOpacity key={c} style={[styles.paletteCell, { backgroundColor: c }, color.toUpperCase() === c && styles.paletteCellActive]}
                      onPress={() => { setColor(c); setHexDraft(c); }} />
                  ))}
                </View>
              ))}
              <View style={styles.hexRow}>
                <View style={[styles.colorDot, { backgroundColor: color }]} />
                <TextInput style={[styles.smallInput, { flex: 1 }]} value={hexDraft} autoCapitalize="characters" autoCorrect={false} maxLength={7}
                  placeholder="#5C98C8" placeholderTextColor={colors.textTertiary}
                  onChangeText={v => {
                    const s = ('#' + v.replace(/[^0-9a-f]/gi, '')).slice(0, 7).toUpperCase();
                    setHexDraft(s);
                    if (isHex(s)) setColor(s);
                  }} />
              </View>
            </View>
          )}

          <Text style={styles.sheetLabel}>{tr('Иконка')}</Text>
          <View style={styles.iconGrid}>
            {(PRESET_ICONS.includes(icon) ? PRESET_ICONS : [icon, ...PRESET_ICONS]).map(ic => (
              <TouchableOpacity key={ic} style={[styles.iconBtn, icon === ic && styles.iconBtnActive]} onPress={() => setIcon(ic)}>
                <MaterialIcons name={ic as any} size={22} color={icon === ic ? colors.white : colors.textSecondary} />
              </TouchableOpacity>
            ))}
          </View>

          <View style={{ height: spacing.md }} />
          </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  backBtn: { padding: spacing.xs, marginRight: spacing.sm },
  title: { flex: 1, ...T.title2, color: colors.text },
  addBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryBg, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { ...T.sectionHeader, color: colors.textSecondary, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm,  },
  catRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.md },
  catRowIndent: { paddingLeft: spacing.lg + 32 },
  catIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  catIconSmall: { width: 32, height: 32, borderRadius: 16 },
  catName: { fontSize: fontSize.md, color: colors.text },
  mandatoryNote: { fontSize: fontSize.xs, color: colors.warning, marginTop: 1 },
  mandatoryBox: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md, gap: spacing.sm },
  mandatoryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  mandatoryTitle: { fontSize: fontSize.md, color: colors.text, fontWeight: '600' },
  mandatoryDesc: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2, lineHeight: 16 },
  mandatoryFields: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
  smallInput: { backgroundColor: colors.cardAlt, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 10, color: colors.text, fontSize: fontSize.md },
  toggle: { width: 44, height: 24, borderRadius: 12, backgroundColor: colors.border, padding: 2, flexShrink: 0 },
  toggleThumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.white },
  toggleThumbOn: { transform: [{ translateX: 20 }] },
  catNameSub: { fontSize: fontSize.sm, color: colors.textSecondary },
  indentLine: { position: 'absolute', left: spacing.lg + 19, top: 0, bottom: 0, width: 1, backgroundColor: colors.border },
  deleteBtn: { padding: spacing.xs },
  restoreBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: spacing.xs },
  restoreText: { fontSize: fontSize.sm, color: colors.primary, fontWeight: '600' },
  overlay: { flex: 1, backgroundColor: colors.scrim },
  topWrap: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', padding: spacing.md, paddingTop: spacing.xxl },
  topSheet: { width: '100%', maxWidth: 520, maxHeight: '88%', backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  sheetHeaderTitle: { flex: 1, textAlign: 'center', fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
  cancelBtn: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  cancelBtnText: { color: colors.textSecondary, fontSize: fontSize.md },
  createBtn: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.round, backgroundColor: colors.primary },
  createBtnText: { color: colors.white, fontSize: fontSize.md, fontWeight: '700' },
  sheet: { ...sheetWidth, backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg, maxHeight: '85%' },
  sheetTitle: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text, marginBottom: spacing.md },
  nameInput: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, color: colors.text, fontSize: fontSize.md, marginBottom: spacing.md },
  typeRow: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md },
  typeBtn: { flex: 1, padding: spacing.sm, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, alignItems: 'center' },
  typeBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  typeBtnText: { fontSize: fontSize.sm, color: colors.textSecondary, fontWeight: '600' },
  typeBtnTextActive: { color: colors.white },
  sheetLabel: { fontSize: fontSize.xs, color: colors.textSecondary, marginBottom: spacing.sm, textTransform: 'uppercase' },
  parentScroll: { marginBottom: spacing.md },
  parentChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, marginRight: spacing.sm },
  parentChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  parentChipText: { fontSize: fontSize.sm, color: colors.textSecondary },
  parentChipTextActive: { color: colors.white, fontWeight: '600' },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  colorDot: { width: 32, height: 32, borderRadius: 16 },
  colorDotActive: { borderWidth: 3, borderColor: colors.text },
  colorMore: { backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
  palette: { backgroundColor: colors.cardAlt, borderRadius: radius.md, padding: spacing.sm, marginBottom: spacing.md, gap: spacing.sm },
  paletteTitle: { fontSize: fontSize.xs, color: colors.textSecondary },
  paletteRow: { flexDirection: 'row', gap: 4 },
  paletteCell: { flex: 1, aspectRatio: 1, borderRadius: 6 },
  paletteCellActive: { borderWidth: 2, borderColor: colors.text },
  hexRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
  iconBtn: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  iconBtnActive: { backgroundColor: colors.primary },
  saveBtn: { backgroundColor: colors.primary, padding: spacing.md, borderRadius: radius.round, alignItems: 'center' },
  saveBtnText: { color: colors.white, fontWeight: '700', fontSize: fontSize.md },
});
}
