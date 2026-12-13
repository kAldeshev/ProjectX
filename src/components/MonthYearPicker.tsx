import React, { useEffect, useMemo, useState } from 'react';
import { View, Modal, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Text } from './AppText';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize } from '../theme';
import { format } from 'date-fns';
import { dateLocale, tr } from '../i18n';

/** Jump to any month: a year switcher and a grid of months. The current month is outlined, the chosen one filled.
 *  With yearOnly, a list of years instead. */
export function MonthYearPicker({ visible, value, onSelect, onClose, yearOnly }: {
  visible: boolean; value: Date; onSelect: (d: Date) => void; onClose: () => void; yearOnly?: boolean;
}) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [year, setYear] = useState(value.getFullYear());
  useEffect(() => { if (visible) setYear(value.getFullYear()); }, [visible, value]);
  const now = new Date();
  const pick = (d: Date) => { onSelect(d); onClose(); };
  const months = Array.from({ length: 12 }, (_, m) => {
    const label = format(new Date(2000, m, 1), 'LLL', { locale: dateLocale() }).replace('.', '');
    return label.charAt(0).toUpperCase() + label.slice(1);
  });
  const years = Array.from({ length: 12 }, (_, i) => now.getFullYear() - 9 + i);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <View style={styles.box} onStartShouldSetResponder={() => true}>
          {!yearOnly && (
            <View style={styles.yearRow}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Предыдущий период')} onPress={() => setYear(y => y - 1)} hitSlop={10}><MaterialIcons name="chevron-left" size={26} color={colors.text} /></TouchableOpacity>
              <Text style={styles.year}>{year}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Следующий период')} onPress={() => setYear(y => y + 1)} hitSlop={10}><MaterialIcons name="chevron-right" size={26} color={colors.text} /></TouchableOpacity>
            </View>
          )}
          <View style={styles.grid}>
            {(yearOnly ? years : months).map((label, i) => {
              const isCurrent = yearOnly ? label === now.getFullYear() : year === now.getFullYear() && i === now.getMonth();
              const isChosen = yearOnly ? label === value.getFullYear() : year === value.getFullYear() && i === value.getMonth();
              return (
                <TouchableOpacity key={i} style={[styles.cell, isCurrent && styles.cellCurrent, isChosen && styles.cellChosen]}
                  onPress={() => pick(yearOnly ? new Date(Number(label), value.getMonth(), 1) : new Date(year, i, 1))}>
                  <Text style={[styles.cellText, isCurrent && { color: colors.primary, fontWeight: '700' }, isChosen && { color: colors.white, fontWeight: '700' }]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity style={styles.today} onPress={() => pick(new Date(now.getFullYear(), now.getMonth(), 1))}>
            <MaterialIcons name="today" size={18} color={colors.primary} />
            <Text style={styles.todayText}>{yearOnly ? tr('Текущий год') : tr('Текущий месяц')}</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
    box: { width: '100%', maxWidth: 360, backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg },
    yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
    year: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm },
    cell: { width: '31%', paddingVertical: spacing.md, borderRadius: radius.md, alignItems: 'center', borderWidth: 1.5, borderColor: 'transparent', backgroundColor: colors.card },
    cellCurrent: { borderColor: colors.primary },
    cellChosen: { backgroundColor: colors.primary, borderColor: colors.primary },
    cellText: { fontSize: fontSize.md, color: colors.text },
    today: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.round, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.primary },
    todayText: { color: colors.primary, fontWeight: '600', fontSize: fontSize.md },
  });
}
