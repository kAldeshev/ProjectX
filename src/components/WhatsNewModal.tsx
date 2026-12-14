import React, { useMemo } from 'react';
import { Modal, View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, type as T } from '../theme';
import { tr } from '../i18n';
import { useLockState } from '../utils/appLock';
import { useWhatsNew, closeWhatsNew, noteLines } from '../utils/whatsNew';

/** «Что нового» after an update: over the main screen, once the app is unlocked. */
export function WhatsNewModal() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const entries = useWhatsNew(s => s.entries);
  const locked = useLockState(s => s.locked);
  if (!entries.length || locked) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={closeWhatsNew}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.icon}>
              <MaterialIcons name="auto-awesome" size={24} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{tr('Что нового')}</Text>
              <Text style={styles.sub}>{tr('Приложение обновлено до версии {version}', { version: entries[0].version })}</Text>
            </View>
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={{ gap: spacing.md }} showsVerticalScrollIndicator={false}>
            {entries.map(e => (
              <View key={e.version} style={{ gap: spacing.xs }}>
                {entries.length > 1 && <Text style={styles.version}>{tr('Версия {version}', { version: e.version })}</Text>}
                {(noteLines(e.notes).length ? noteLines(e.notes) : [tr('Исправления и улучшения.')]).map((l, i) => (
                  <Text key={i} style={styles.note}>{l}</Text>
                ))}
              </View>
            ))}
          </ScrollView>
          <Text style={styles.footnote}>{tr('Отключить это окно можно в Настройки → Обновления')}</Text>
          <TouchableOpacity style={styles.btn} onPress={closeWhatsNew} accessibilityRole="button">
            <Text style={styles.btnText}>{tr('Понятно')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (colors: ColorPalette) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  card: { width: '100%', maxWidth: 480, maxHeight: '80%', backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryBg },
  title: { ...T.headline, fontSize: 20, color: colors.text },
  sub: { ...T.footnote, color: colors.textSecondary, marginTop: 2 },
  scroll: { flexGrow: 0 },
  version: { ...T.subhead, fontWeight: '700', color: colors.text },
  note: { ...T.subhead, color: colors.text },
  footnote: { ...T.caption, color: colors.textTertiary, textAlign: 'center' },
  btn: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: spacing.sm + 4 },
  btnText: { ...T.headline, color: '#fff' },
});
