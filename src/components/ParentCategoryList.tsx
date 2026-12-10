import React, { useMemo } from 'react';
import { ScrollView, TouchableOpacity, View, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { Category } from '../types';
import { CategoryIcon } from './CategoryIcon';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { tr } from '../i18n';
import { fontSize, spacing, radius } from '../theme';

interface Props {
  parents: Category[];
  /** '' or undefined: no parent (a top-level category). */
  value: string | undefined;
  onChange: (id: string | undefined) => void;
  maxHeight?: number;
}

/** Choosing the parent of a new category: a short scrolling list with icons, «Без родителя» first. */
export function ParentCategoryList({ parents, value, onChange, maxHeight = 220 }: Props) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const rows: (Category | null)[] = [null, ...parents];
  return (
    <View style={[styles.box, { maxHeight }]}>
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator>
        {rows.map((p, i) => {
          const selected = p ? value === p.id : !value;
          return (
            <TouchableOpacity
              key={p?.id ?? '__none'}
              style={[styles.row, i < rows.length - 1 && styles.sep, selected && styles.rowActive]}
              onPress={() => onChange(p ? p.id : undefined)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
            >
              {p ? (
                <CategoryIcon icon={p.icon} color={p.color} size="sm" />
              ) : (
                <View style={styles.noneIcon}><MaterialIcons name="remove" size={16} color={colors.textSecondary} /></View>
              )}
              <Text style={[styles.text, selected && styles.textActive]} numberOfLines={1}>
                {p ? p.name : tr('Без родителя (основная категория)')}
              </Text>
              {selected && <MaterialIcons name="check" size={20} color={colors.primary} />}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    box: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden', backgroundColor: colors.surface },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: 8 },
    rowActive: { backgroundColor: colors.primaryBg },
    sep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    noneIcon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cardAlt },
    text: { flex: 1, fontSize: fontSize.md, color: colors.text },
    textActive: { color: colors.primary, fontWeight: '600' },
  });
}
