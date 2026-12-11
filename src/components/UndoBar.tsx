import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { Text } from './AppText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTransactionsStore, LastAction } from '../store/useTransactionsStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, type as T, shadow } from '../theme';
import { haptic } from '../utils/haptics';
import { tr } from '../i18n';
import { useIsDesktop } from '../desktop';

const SHOW_MS = 5000;

// A just-added operation is easy to delete by hand, so only changes and deletions offer an undo.
const LABELS: Record<Exclude<LastAction['kind'], 'add'>, string> = {
  update: 'Операция изменена',
  remove: 'Операция удалена',
  bulkUpdate: 'Операции изменены',
  bulkRemove: 'Операции удалены',
};

/**
 * When «Отмена последнего действия» is on in Настройки, a bar appears for a few seconds
 * after an operation is changed or deleted, with a button that takes it back.
 */
export function UndoBar() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  // On the desktop the bar is always offered: Ctrl+Z and bulk changes rely on it.
  const desktop = useIsDesktop();
  const enabled = useSettingsStore(s => !!s.settings.undoEnabled) || desktop;
  const lastAction = useTransactionsStore(s => s.lastAction);
  const [shown, setShown] = useState<LastAction | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!enabled || !lastAction || lastAction.kind === 'add') { hide(); return; }
    setShown(lastAction);
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(hide, SHOW_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [lastAction, enabled]);

  function hide() {
    Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setShown(null));
  }

  if (!shown) return null;
  return (
    <Animated.View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + 96, opacity }]}>
      <View style={styles.bar}>
        <Text style={styles.text} numberOfLines={1}>{shown.kind === 'add' ? '' : tr(LABELS[shown.kind])}</Text>
        <TouchableOpacity
          onPress={() => { haptic.medium(); useTransactionsStore.getState().undoLast(); hide(); }}
          hitSlop={10}
          accessibilityRole="button"
        >
          <Text style={styles.action}>{tr('Отменить')}</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    wrap: { position: 'absolute', left: spacing.md, right: spacing.md, alignItems: 'center' },
    bar: {
      flexDirection: 'row', alignItems: 'center', gap: spacing.md, maxWidth: 480, width: '100%',
      backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4,
      ...shadow.lg,
    },
    text: { ...T.subhead, color: colors.text, flex: 1 },
    action: { ...T.subhead, color: colors.primary, fontWeight: '700' },
  });
}
