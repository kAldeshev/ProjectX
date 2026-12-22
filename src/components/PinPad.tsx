import React, { useMemo, useState, useEffect } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, type as T } from '../theme';
import { haptic } from '../utils/haptics';
import { tr } from '../i18n';
import { PIN_LENGTH, pinWaitMs } from '../utils/appLock';

interface Props {
  title: string;
  subtitle?: string;
  /** Called with the full PIN; return false to show an error and clear the dots. */
  onComplete: (pin: string) => Promise<boolean> | boolean;
  /** Shows a fingerprint key in the bottom-left corner. */
  onBiometric?: () => void;
  /** Resets the entered digits whenever this value changes (e.g. between "enter" and "repeat"). */
  resetKey?: string;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'];

/** A numeric PIN keypad with dots, used by the lock screen and when setting the PIN. */
export function PinPad({ title, subtitle, onComplete, onBiometric, resetKey }: Props) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  // Seconds left of the pause after too many wrong PINs.
  const [pause, setPause] = useState(0);

  const readPause = () => pinWaitMs().then(ms => setPause(Math.ceil(ms / 1000)));
  useEffect(() => { setPin(''); setError(false); readPause(); }, [resetKey]);
  const paused = pause > 0;
  useEffect(() => {
    if (!paused) return;
    const t = setInterval(readPause, 1000);
    return () => clearInterval(t);
  }, [paused]);

  const press = async (key: string) => {
    if (busy) return;
    if (key === 'bio') { onBiometric?.(); return; }
    if (paused) return;
    haptic.light();
    if (key === 'del') { setPin(p => p.slice(0, -1)); setError(false); return; }
    const next = (pin + key).slice(0, PIN_LENGTH);
    setPin(next);
    setError(false);
    if (next.length < PIN_LENGTH) return;
    setBusy(true);
    const ok = await onComplete(next);
    setBusy(false);
    if (!ok) {
      haptic.error();
      setError(true);
      setPin('');
      readPause();
    }
  };

  return (
    <View style={styles.wrap}>
      <MaterialIcons name="lock" size={36} color={colors.primary} />
      <Text style={styles.title}>{title}</Text>
      <Text style={[styles.subtitle, (error || paused) && { color: colors.expense }]}>
        {paused ? tr('Слишком много попыток. Подождите {time}', { time: `${Math.floor(pause / 60)}:${String(pause % 60).padStart(2, '0')}` })
          : error ? tr('Неверный PIN-код') : subtitle ?? ' '}
      </Text>
      <View style={styles.dots}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <View key={i} style={[styles.dot, i < pin.length && styles.dotFilled, error && { borderColor: colors.expense }]} />
        ))}
      </View>
      <View style={styles.keys}>
        {KEYS.map(k => {
          if (k === 'bio' && !onBiometric) return <View key={k} style={styles.key} />;
          return (
            <TouchableOpacity
              key={k}
              style={[styles.key, k !== 'bio' && k !== 'del' && styles.keyDigit]}
              onPress={() => press(k)}
              accessibilityLabel={k === 'bio' ? tr('Войти по отпечатку или лицу') : k === 'del' ? tr('Стереть') : k}
            >
              {k === 'bio' ? <MaterialIcons name="fingerprint" size={32} color={colors.primary} />
                : k === 'del' ? <MaterialIcons name="backspace" size={26} color={colors.textSecondary} />
                : <Text style={styles.keyText}>{k}</Text>}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    wrap: { alignItems: 'center', paddingHorizontal: spacing.lg },
    title: { ...T.title3, color: colors.text, marginTop: spacing.md },
    subtitle: { ...T.subhead, color: colors.textSecondary, marginTop: spacing.xs, textAlign: 'center' },
    dots: { flexDirection: 'row', gap: spacing.lg, marginVertical: spacing.xl },
    dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: colors.textSecondary },
    dotFilled: { backgroundColor: colors.primary, borderColor: colors.primary },
    keys: { flexDirection: 'row', flexWrap: 'wrap', width: 3 * 84, justifyContent: 'space-between', rowGap: spacing.md },
    key: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
    keyDigit: { backgroundColor: colors.card },
    keyText: { fontSize: 28, fontWeight: '400', color: colors.text },
  });
}
