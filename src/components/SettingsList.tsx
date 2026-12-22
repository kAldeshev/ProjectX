import React, { useMemo } from 'react';
import { View, StyleSheet, Pressable, Switch, TouchableOpacity } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTourTarget } from './Tour';
import { spacing, radius, type as T } from '../theme';
import { haptic } from '../utils/haptics';
import { ColorPalette } from '../theme/ThemeContext';
import { tr } from '../i18n';

/** The title bar of a settings sub-screen: a back arrow and a centred title. */
export function SettingsHeader({ title, colors, onBack }: { title: string; colors: ColorPalette; onBack?: () => void }) {
  const navigation = useNavigation();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.header}>
      <TouchableOpacity onPress={onBack ?? (() => navigation.goBack())} style={styles.headerBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={tr('Назад')}>
        <MaterialIcons name="arrow-back" size={24} color={colors.text} />
      </TouchableOpacity>
      <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
      <View style={styles.headerBtn} />
    </View>
  );
}

// An inset group with an optional small-caps header and a footnote below it.
export function Group({ title, footer, children, colors }: { title?: string; footer?: string; children: React.ReactNode; colors: ColorPalette }) {
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.groupWrap}>
      {title ? <Text style={styles.groupTitle}>{title}</Text> : null}
      <View style={styles.group}>{children}</View>
      {footer ? <Text style={styles.groupFooter}>{footer}</Text> : null}
    </View>
  );
}

export type RowProps = {
  icon: string; tint: string; label: string; value?: string; colors: ColorPalette;
  onPress?: () => void; toggle?: boolean; onToggle?: (v: boolean) => void; last?: boolean; tourId?: string;
  /** A switch that is shown but cannot be changed (for an option that is always on). */
  locked?: boolean;
  /** A second, smaller line under the label. */
  hint?: string;
};

// A Settings-style row: tinted glyph, label, then a value + chevron or a switch.
export function Row({ icon, tint, label, value, onPress, toggle, onToggle, last, tourId, locked, hint, colors }: RowProps) {
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const ref = useTourTarget(tourId ?? '', !!tourId);
  const isToggle = onToggle !== undefined || locked;
  const content = (
    <>
      {/* Same look as the category icons: the glyph in its colour on a faint circle of it. */}
      <View style={[styles.rowIcon, { backgroundColor: `${tint}22` }]}>
        <MaterialIcons name={icon as any} size={19} color={tint} />
      </View>
      <View style={[styles.rowBody, !last && styles.rowBodySep]}>
        <View style={{ flex: 1, paddingVertical: hint ? 8 : 0 }}>
          <Text style={styles.rowLabel} numberOfLines={isToggle ? 2 : 1}>{label}</Text>
          {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
        </View>
        {isToggle ? (
          <Switch
            value={!!toggle}
            disabled={locked}
            onValueChange={v => { haptic.selection(); onToggle?.(v); }}
            trackColor={{ false: colors.fill, true: colors.success }}
            thumbColor="#FFFFFF"
            {...({ activeThumbColor: '#FFFFFF' } as object)}
            ios_backgroundColor={colors.fill}
          />
        ) : (
          <View style={styles.rowRight}>
            {value ? <Text style={styles.rowValue} numberOfLines={1}>{value}</Text> : null}
            <MaterialIcons name="chevron-right" size={22} color={colors.textTertiary} />
          </View>
        )}
      </View>
    </>
  );
  if (isToggle) {
    return (
      <Pressable
        ref={ref}
        style={styles.row}
        disabled={locked}
        onPress={() => { haptic.selection(); onToggle?.(!toggle); }}
        accessibilityRole="switch"
        accessibilityState={{ checked: !!toggle, disabled: !!locked }}
      >
        {content}
      </Pressable>
    );
  }
  return (
    <Pressable ref={ref} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]} accessibilityRole="button">
      {content}
    </Pressable>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
    headerBtn: { width: 40, alignItems: 'center' },
    headerTitle: { flex: 1, ...T.headline, color: colors.text, textAlign: 'center' },
    groupWrap: { marginTop: spacing.lg - 4, marginHorizontal: spacing.md },
    groupTitle: { ...T.sectionHeader, color: colors.textSecondary, paddingHorizontal: spacing.md, marginBottom: 6 },
    groupFooter: { ...T.footnote, color: colors.textSecondary, paddingHorizontal: spacing.md, marginTop: 6 },
    group: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.md, minHeight: 46 },
    rowPressed: { backgroundColor: colors.cardAlt },
    rowIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md - 2 },
    rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', paddingRight: spacing.sm + 2, minHeight: 46 },
    rowBodySep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    rowLabel: { ...T.body, color: colors.text },
    rowHint: { ...T.footnote, color: colors.textSecondary, marginTop: 2 },
    rowRight: { flexDirection: 'row', alignItems: 'center', gap: 2, maxWidth: '55%' },
    rowValue: { ...T.body, color: colors.textSecondary },
  });
}
