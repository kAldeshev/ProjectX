import React, { useMemo } from 'react';
import { Modal, View, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, type as T } from '../theme';
import { tr } from '../i18n';
import { useLockState } from '../utils/appLock';
import { useWhatsNew } from '../utils/whatsNew';
import { useUsage, setUsageEnabled } from '../utils/usage';
import { openPrivacy } from '../utils/about';

/** «Помочь улучшить приложение?» — right after the welcome screens; after a «no» again in 3 months, then every 12. */
export function UsageConsentModal() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const ask = useUsage(s => s.ask);
  const locked = useLockState(s => s.locked);
  const whatsNew = useWhatsNew(s => s.entries.length > 0);
  if (!ask || locked || whatsNew) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => setUsageEnabled(false)}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.icon}><MaterialIcons name="insights" size={24} color={colors.primary} /></View>
            <Text style={[styles.title, { flex: 1 }]}>{tr('Помочь улучшить приложение?')}</Text>
          </View>
          <Text style={styles.text}>{tr('Разрешите отправлять анонимную статистику: сколько раз используются функции приложения, а также версию приложения, платформу и язык. Это помогает понять, что улучшать.')}</Text>
          {/* The small print: what is never sent, where the details are, how to change the decision. */}
          <Text style={styles.muted}>
            {tr('Суммы, тексты, названия категорий и счетов, вопросы к ИИ, почта и аккаунты не отправляются никогда.')}{' '}
            {tr('Подробнее — в')}{' '}
            <Text style={styles.link} onPress={openPrivacy} accessibilityRole="link">{tr('политике конфиденциальности')}</Text>.{' '}
            {tr('Изменить решение: Настройки → О программе.')}
          </Text>
          <TouchableOpacity style={styles.btn} onPress={() => setUsageEnabled(true)} accessibilityRole="button">
            <Text style={styles.btnText}>{tr('Разрешить')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.btn2} onPress={() => setUsageEnabled(false)} accessibilityRole="button">
            <Text style={styles.btn2Text}>{tr('Не отправлять')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (colors: ColorPalette) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  card: { width: '100%', maxWidth: 480, backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.xs },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryBg },
  title: { ...T.headline, fontSize: 20, color: colors.text },
  text: { ...T.subhead, color: colors.text },
  muted: { ...T.caption, color: colors.textSecondary },
  link: { color: colors.primary, textDecorationLine: 'underline' },
  btn: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: spacing.sm + 4, marginTop: spacing.sm },
  btnText: { ...T.headline, color: '#fff' },
  btn2: { alignItems: 'center', paddingVertical: spacing.sm + 2 },
  btn2Text: { ...T.headline, color: colors.textSecondary },
});
