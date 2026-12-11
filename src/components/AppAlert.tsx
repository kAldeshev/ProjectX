import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Modal, View, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, type as T, shadow, motion } from '../theme';
import { haptic } from '../utils/haptics';

export interface AlertButton {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

interface AlertRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
}

let enqueue: ((req: AlertRequest) => void) | null = null;
let nextId = 1;

// Drop-in replacement for React Native's Alert: the native one ignores the app theme
// and does nothing on the web.
export const Alert = {
  alert(title: string, message?: string, buttons?: (AlertButton | null | undefined | false)[]) {
    const list = (buttons ?? []).filter(Boolean) as AlertButton[];
    enqueue?.({ id: nextId++, title, message, buttons: list.length > 0 ? list : [{ text: 'OK' }] });
  },
};

export function AlertHost() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [queue, setQueue] = useState<AlertRequest[]>([]);

  useEffect(() => {
    enqueue = req => setQueue(q => [...q, req]);
    return () => { enqueue = null; };
  }, []);

  const current = queue[0];

  const press = (button?: AlertButton) => {
    setQueue(q => q.slice(1));
    button?.onPress?.();
  };

  const dismiss = () => press(current?.buttons.find(b => b.style === 'cancel'));

  const buttonColor = (b: AlertButton) =>
    b.style === 'destructive' ? colors.error : colors.income;

  // The alert materialises: it settles from slightly larger to its size on a critically damped spring.
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!current) return;
    appear.setValue(0);
    Animated.spring(appear, { toValue: 1, ...motion.snappy, useNativeDriver: true }).start();
    if (current.buttons.some(b => b.style === 'destructive')) haptic.warning();
  }, [current]);

  const n = current?.buttons.length ?? 0;
  const row = n === 2;

  // Mounted afresh for every alert: on the web a modal opened later is drawn above earlier ones,
  // so an alert raised from inside another modal (a form) shows on top of it, not under it.
  if (!current) return null;
  return (
    <Modal key={current.id} visible transparent animationType="fade" onRequestClose={dismiss} statusBarTranslucent>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={dismiss}>
        <Animated.View style={[styles.box, { opacity: appear, transform: [{ scale: appear.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1] }) }] }]}>
          <TouchableOpacity activeOpacity={1}>
            <View style={styles.textBlock}>
              {!!current?.title && <Text style={styles.title}>{current.title}</Text>}
              {!!current?.message && <Text style={styles.message}>{current.message}</Text>}
            </View>
            <View style={[styles.buttons, row && styles.buttonsRow]}>
              {current?.buttons.map((b, i) => (
                <Pressable
                  key={i}
                  style={({ pressed }) => [styles.button, row && i > 0 && styles.buttonDividerLeft, pressed && styles.buttonPressed]}
                  onPress={() => press(b)}
                >
                  <Text style={[styles.buttonText, { color: buttonColor(b) }, b.style === 'cancel' && styles.buttonTextBold]} numberOfLines={2}>
                    {b.text ?? 'OK'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </TouchableOpacity>
        </Animated.View>
      </TouchableOpacity>
    </Modal>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
    },
    box: {
      backgroundColor: colors.scheme === 'light' ? '#F7F7F9' : '#2A2A2D',
      borderRadius: 16,
      width: '100%',
      maxWidth: 300,
      overflow: 'hidden',
      ...shadow.lg,
    },
    textBlock: { paddingTop: spacing.lg, paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: 4 },
    title: { ...T.headline, color: colors.text, textAlign: 'center' },
    message: { ...T.footnote, color: colors.text, textAlign: 'center' },
    buttons: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderLight },
    buttonsRow: { flexDirection: 'row' },
    button: { flex: 1, minHeight: 44, paddingVertical: 11, paddingHorizontal: spacing.sm, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight },
    buttonDividerLeft: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.borderLight },
    buttonPressed: { backgroundColor: colors.scheme === 'light' ? '#E5E5EA' : '#3A3A3C' },
    buttonText: { ...T.body, textAlign: 'center' },
    buttonTextBold: { fontWeight: '600' },
  });
}
