import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, TouchableOpacity, View, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUpdateStore, dismissUpdate, installUpdate, cancelUpdateDownload, clearUpdateError } from '../utils/updates';
import { Alert } from './AppAlert';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { tr } from '../i18n';

/** «Доступна новая версия»: tap to see what's new and download, swipe aside to hide for a week. */
export function UpdateBanner() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { latest, banner, download, progress, downloadError } = useUpdateStore();
  const dx = useRef(new Animated.Value(0)).current;
  const insets = useSafeAreaInsets();

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderMove: Animated.event([null, { dx }], { useNativeDriver: false }),
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) > 90) {
        Animated.timing(dx, { toValue: g.dx > 0 ? 500 : -500, duration: 160, useNativeDriver: false }).start(() => {
          dismissUpdate();
          dx.setValue(0);
        });
      } else {
        Animated.spring(dx, { toValue: 0, useNativeDriver: false }).start();
      }
    },
  }), [dx]);

  // Downloading inside the app: a card with a filling bar.
  if (download !== 'idle' && latest) {
    const pct = Math.round(progress * 100);
    return (
      <View style={[styles.card, { top: insets.top + spacing.xs, flexDirection: 'column', alignItems: 'stretch' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <MaterialIcons name={download === 'error' ? 'error-outline' : 'system-update'} size={22} color={download === 'error' ? colors.expense : colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>
              {download === 'error' ? tr('Не удалось скачать обновление') : download === 'installing' ? tr('Устанавливаем версию {version}…', { version: latest.version }) : tr('Загрузка версии {version}', { version: latest.version })}
            </Text>
            <Text style={styles.sub} numberOfLines={2}>
              {download === 'error' ? downloadError : download === 'installing' ? tr('Подтвердите установку в окне Android') : `${pct}%`}
            </Text>
          </View>
          {download === 'error' ? (
            <>
              <TouchableOpacity onPress={() => installUpdate(latest)} hitSlop={10}><Text style={styles.action}>{tr('Повторить')}</Text></TouchableOpacity>
              <TouchableOpacity onPress={clearUpdateError} hitSlop={10} accessibilityLabel={tr('Закрыть')}>
                <MaterialIcons name="close" size={20} color={colors.textTertiary} />
              </TouchableOpacity>
            </>
          ) : download === 'downloading' ? (
            <TouchableOpacity onPress={cancelUpdateDownload} hitSlop={10}><Text style={styles.action}>{tr('Отмена')}</Text></TouchableOpacity>
          ) : null}
        </View>
        {download !== 'error' && (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.max(2, pct)}%` }]} />
          </View>
        )}
      </View>
    );
  }

  if (!banner || !latest) return null;

  const open = () => {
    Alert.alert(tr('Версия {version}', { version: latest.version }), latest.notes || tr('Исправления и улучшения.'), [
      { text: tr('Позже'), style: 'cancel', onPress: () => dismissUpdate() },
      { text: tr('Обновить'), onPress: () => installUpdate(latest) },
    ]);
  };

  return (
    <Animated.View style={[styles.card, { top: insets.top + spacing.xs }, { transform: [{ translateX: dx }], opacity: dx.interpolate({ inputRange: [-200, 0, 200], outputRange: [0.3, 1, 0.3] }) }]}
      {...pan.panHandlers}>
      <TouchableOpacity style={styles.body} onPress={open} activeOpacity={0.8} accessibilityRole="button"
        accessibilityLabel={tr('Доступна версия {version}. Подробнее', { version: latest.version })}>
        <MaterialIcons name="system-update" size={22} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{tr('Доступна версия')} {latest.version}</Text>
          <Text style={styles.sub}>{tr('Нажмите, чтобы обновить. Смахните, чтобы скрыть на неделю')}</Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => dismissUpdate()} hitSlop={10} accessibilityLabel={tr('Скрыть')}>
        <MaterialIcons name="close" size={20} color={colors.textTertiary} />
      </TouchableOpacity>
    </Animated.View>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    // Floats over every screen at the top, above the navigation.
    card: { position: 'absolute', left: spacing.md, right: spacing.md, zIndex: 50, elevation: 8, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary, borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
    body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    title: { ...T.subhead, fontWeight: '600', color: colors.text },
    sub: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
    action: { ...T.subhead, fontWeight: '700', color: colors.primary },
    track: { height: 6, borderRadius: 3, backgroundColor: colors.cardAlt, marginTop: spacing.sm, overflow: 'hidden' },
    fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  });
}
