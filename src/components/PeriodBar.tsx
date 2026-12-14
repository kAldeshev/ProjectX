import React, { useMemo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet, Modal } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { startOfDay, endOfDay } from 'date-fns';
import { Text } from './AppText';
import { MonthYearPicker } from './MonthYearPicker';
import { DatePicker } from './DatePicker';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { fontSize, spacing, radius, type as T, shadow } from '../theme';
import { formatMonthYearShort, addMonths, subMonths } from '../utils/dateUtils';
import { useSettingsStore } from '../store/useSettingsStore';
import { tr, localeTag } from '../i18n';

// The period choice of «Аналитика» as a piece to reuse: week, month, year or any range of days,
// with arrows to step back and forth and a picker on the title.

export type PeriodKind = 'weekly' | 'monthly' | 'yearly' | 'period';
const LABELS: Record<PeriodKind, string> = { weekly: 'Неделя', monthly: 'Месяц', yearly: 'Год', period: 'Период' };

export interface PeriodState {
  kind: PeriodKind;
  anchor: Date;
  range: { start: Date; end: Date };
}

const shortDay = (d: Date) => d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' });

function weekBounds(date: Date, startOfWeek: number) {
  const dow = date.getDay();
  const offset = startOfWeek === 1 ? (dow === 0 ? -6 : 1 - dow) : -dow;
  const start = new Date(date); start.setDate(start.getDate() + offset); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 6); end.setHours(23, 59, 59, 999);
  return { start, end };
}

/** The first and last moment of the chosen period. */
export function periodBounds(p: PeriodState, startOfWeek: number) {
  const d = p.anchor;
  if (p.kind === 'monthly') return { start: new Date(d.getFullYear(), d.getMonth(), 1), end: endOfDay(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
  if (p.kind === 'yearly') return { start: new Date(d.getFullYear(), 0, 1), end: endOfDay(new Date(d.getFullYear(), 11, 31)) };
  if (p.kind === 'weekly') return weekBounds(d, startOfWeek);
  return { start: startOfDay(p.range.start), end: endOfDay(p.range.end) };
}

export function usePeriod() {
  const startOfWeek = useSettingsStore(s => s.settings.startOfWeek);
  const [state, setState] = useState<PeriodState>(() => {
    const now = new Date();
    return { kind: 'monthly', anchor: now, range: { start: new Date(now.getFullYear(), now.getMonth(), 1), end: now } };
  });
  const bounds = useMemo(() => periodBounds(state, startOfWeek), [state, startOfWeek]);
  return { state, setState, bounds };
}

export function PeriodBar({ state, setState }: { state: PeriodState; setState: (s: PeriodState) => void }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const startOfWeek = useSettingsStore(s => s.settings.startOfWeek);
  const [menu, setMenu] = useState(false);
  const [monthPicker, setMonthPicker] = useState(false);
  const [rangeModal, setRangeModal] = useState(false);
  const [draft, setDraft] = useState(state.range);
  const [picking, setPicking] = useState<'start' | 'end' | null>(null);

  const step = (dir: 1 | -1) => {
    const d = new Date(state.anchor);
    if (state.kind === 'monthly') return setState({ ...state, anchor: dir === 1 ? addMonths(d, 1) : subMonths(d, 1) });
    if (state.kind === 'yearly') { d.setFullYear(d.getFullYear() + dir); return setState({ ...state, anchor: d }); }
    if (state.kind === 'weekly') { d.setDate(d.getDate() + dir * 7); return setState({ ...state, anchor: d }); }
    // A range moves by its own length.
    const r = state.range;
    const len = Math.round((startOfDay(r.end).getTime() - startOfDay(r.start).getTime()) / 86400000) + 1;
    const start = new Date(r.start); start.setDate(start.getDate() + dir * len);
    const end = new Date(r.end); end.setDate(end.getDate() + dir * len);
    setState({ ...state, range: { start, end } });
  };

  const title = useMemo(() => {
    if (state.kind === 'monthly') return formatMonthYearShort(state.anchor);
    if (state.kind === 'yearly') return String(state.anchor.getFullYear());
    const b = periodBounds(state, startOfWeek);
    return `${shortDay(b.start)} – ${shortDay(b.end)}`;
  }, [state, startOfWeek]);

  const openTitle = () => {
    if (state.kind === 'period') { setDraft(state.range); setRangeModal(true); } else setMonthPicker(true);
  };

  return (
    <>
      <View style={styles.bar}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Предыдущий период')} hitSlop={8} onPress={() => step(-1)} style={styles.arrow}>
          <MaterialIcons name="chevron-left" size={26} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity onPress={openTitle} style={styles.titleBtn} accessibilityRole="button">
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <MaterialIcons name={state.kind === 'period' ? 'date-range' : 'arrow-drop-down'} size={18} color={colors.textSecondary} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Следующий период')} hitSlop={8} onPress={() => step(1)} style={styles.arrow}>
          <MaterialIcons name="chevron-right" size={26} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.kindBtn} onPress={() => setMenu(true)} accessibilityRole="button">
          <Text style={styles.kindText}>{tr(LABELS[state.kind])}</Text>
          <MaterialIcons name="arrow-drop-down" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <MonthYearPicker visible={monthPicker} value={state.anchor} yearOnly={state.kind === 'yearly'} onClose={() => setMonthPicker(false)}
        onSelect={d => setState({ ...state, anchor: d })} />

      <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
        <TouchableOpacity style={styles.overlay} onPress={() => setMenu(false)} activeOpacity={1}>
          <View style={styles.menu}>
            {(Object.keys(LABELS) as PeriodKind[]).map(k => (
              <TouchableOpacity key={k} style={[styles.option, state.kind === k && styles.optionActive]}
                onPress={() => {
                  setMenu(false);
                  setState({ ...state, kind: k });
                  if (k === 'period') { setDraft(state.range); setRangeModal(true); }
                }}>
                <Text style={[styles.optionText, state.kind === k && styles.optionTextActive]}>{tr(LABELS[k])}</Text>
                {state.kind === k && <MaterialIcons name="check" size={16} color={colors.primary} />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal visible={rangeModal} transparent animationType="fade" onRequestClose={() => setRangeModal(false)}>
        <TouchableOpacity style={styles.overlay} onPress={() => setRangeModal(false)} activeOpacity={1}>
          <View style={styles.rangeBox} onStartShouldSetResponder={() => true}>
            <Text style={styles.rangeTitle}>{tr('Период')}</Text>
            {(['start', 'end'] as const).map(k => (
              <TouchableOpacity key={k} style={styles.rangeRow} onPress={() => setPicking(k)}>
                <Text style={styles.rangeLabel}>{k === 'start' ? tr('С') : tr('По')}</Text>
                <Text style={styles.rangeValue}>{draft[k].toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' })}</Text>
                <MaterialIcons name="event" size={20} color={colors.primary} />
              </TouchableOpacity>
            ))}
            <View style={styles.presets}>
              {[7, 30, 90].map(n => (
                <TouchableOpacity key={n} style={styles.chip} onPress={() => {
                  const end = new Date(); const start = new Date(); start.setDate(end.getDate() - n + 1);
                  setDraft({ start, end });
                }}>
                  <Text style={styles.chipText}>{tr('{n} дн.', { n })}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={styles.apply} onPress={() => {
              const r = draft.start <= draft.end ? draft : { start: draft.end, end: draft.start };
              setState({ ...state, kind: 'period', range: r });
              setRangeModal(false);
            }}>
              <Text style={styles.applyText}>{tr('Применить')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
        {picking && (
          <DatePicker value={draft[picking]} onClose={d => { const k = picking; setPicking(null); if (d) setDraft(r => ({ ...r, [k]: d })); }} />
        )}
      </Modal>
    </>
  );
}

const makeStyles = (colors: ColorPalette) => StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm },
  arrow: { padding: spacing.xs },
  titleBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  title: { ...T.subhead, color: colors.text, fontWeight: '600', flexShrink: 1 },
  kindBtn: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.sm },
  kindText: { ...T.subhead, color: colors.primary, fontWeight: '500' },
  overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  menu: { backgroundColor: colors.surface, borderRadius: radius.lg + 2, padding: spacing.xs, minWidth: 200, ...shadow.lg },
  option: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md },
  optionActive: { backgroundColor: colors.cardAlt },
  optionText: { fontSize: fontSize.md, color: colors.text },
  optionTextActive: { color: colors.primary, fontWeight: '600' },
  rangeBox: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg },
  rangeTitle: { ...T.headline, color: colors.text, marginBottom: spacing.md },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rangeLabel: { ...T.subhead, color: colors.textSecondary, width: 28 },
  rangeValue: { ...T.body, color: colors.text, flex: 1 },
  presets: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  chip: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  chipText: { ...T.footnote, color: colors.textSecondary },
  apply: { marginTop: spacing.lg, backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.sm + 2, alignItems: 'center' },
  applyText: { color: colors.white, fontWeight: '700', fontSize: 16 },
});
