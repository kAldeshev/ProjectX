import React, { useMemo, useState } from 'react';
import { Modal, View, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { format } from 'date-fns';
import { useColors, ColorPalette, darkColors } from '../theme/ThemeContext';
import { fontSize, spacing, radius } from '../theme';
import type { DatePickerProps } from './DatePicker';
import { tr } from '../i18n';

export function DatePicker({ value, onClose, mode = 'date' }: DatePickerProps) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [text, setText] = useState(format(value, mode === 'time' ? 'HH:mm' : 'yyyy-MM-dd'));

  const confirm = () => {
    if (mode === 'time') {
      const [h, min] = text.split(':').map(Number);
      if (isNaN(h) || isNaN(min)) return onClose();
      const next = new Date(value);
      next.setHours(h, min, 0, 0);
      return onClose(next);
    }
    const [y, m, d] = text.split('-').map(Number);
    if (!y || !m || !d) return onClose();
    const next = new Date(value);
    next.setFullYear(y, m - 1, d);
    onClose(next);
  };

  const input = React.createElement('input', {
    type: mode === 'time' ? 'time' : 'date',
    value: text,
    autoFocus: true,
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
    onKeyDown: (e: { key: string }) => { if (e.key === 'Enter') confirm(); },
    style: {
      fontSize: 18,
      padding: 10,
      borderRadius: 8,
      border: `1px solid ${colors.border}`,
      background: colors.surface,
      color: colors.text,
      colorScheme: colors.bg === darkColors.bg ? 'dark' : 'light',
      fontFamily: 'inherit',
    },
  });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => onClose()}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => onClose()}>
        <TouchableOpacity activeOpacity={1} style={styles.box}>
          <Text style={styles.title}>{mode === 'time' ? tr('Время') : tr('Дата')}</Text>
          {input}
          <View style={styles.buttons}>
            <TouchableOpacity style={styles.button} onPress={() => onClose()}>
              <Text style={[styles.buttonText, { color: colors.textSecondary }]}>{tr('Отмена')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.button} onPress={confirm}>
              <Text style={[styles.buttonText, styles.bold, { color: colors.primary }]}>{tr('Готово')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center' },
    box: { backgroundColor: colors.card, borderRadius: radius.xl, padding: spacing.lg, paddingBottom: spacing.sm, minWidth: 300 },
    title: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text, marginBottom: spacing.md },
    buttons: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.md },
    button: { paddingVertical: spacing.md, paddingHorizontal: spacing.md },
    buttonText: { fontSize: fontSize.md },
    bold: { fontWeight: '700' },
  });
}
