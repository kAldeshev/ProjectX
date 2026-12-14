import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Text } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { MaterialIcons } from '@expo/vector-icons';
import { SettingsHeader, Group, Row } from '../components/SettingsList';
import { useSettingsStore } from '../store/useSettingsStore';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, type as T } from '../theme';
import { tr, localeTag } from '../i18n';
import { APP_VERSION, ReleaseEntry, checkForUpdate, fetchReleaseHistory, installUpdate, isNewer, useUpdateStore } from '../utils/updates';

/** Settings → «Обновления»: the installed version, a newer one if there is, and what changed in every version. */
export function UpdatesScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const latest = useUpdateStore(s => s.latest);
  const checking = useUpdateStore(s => s.checking);
  const whatsNew = useSettingsStore(s => s.settings.whatsNewEnabled !== false);
  const updateSettings = useSettingsStore(s => s.update);
  const [list, setList] = useState<ReleaseEntry[] | null>(null);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    checkForUpdate(true).catch(() => {});
    fetchReleaseHistory().then(setList).catch(e => { setList(l => l ?? []); setError(String(e?.message ?? e)); });
  };
  useEffect(load, []);

  const dateText = (iso: string) => {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' });
  };
  // Release notes are short markdown lists: show them as plain lines with bullets.
  const lines = (notes: string) => notes.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    .map(l => l.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '• ').replace(/\*\*(.+?)\*\*/g, '$1'));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Обновления')} colors={colors} />
      <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md }} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Text style={styles.current}>{tr('Установлена версия {APP_VERSION}', { APP_VERSION })}</Text>
          {latest ? (
            <TouchableOpacity style={styles.btn} onPress={() => installUpdate(latest)}>
              <MaterialIcons name="system-update" size={20} color="#fff" />
              <Text style={styles.btnText}>{tr('Обновить до {version}', { version: latest.version })}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.muted}>{checking ? tr('Проверка…') : tr('У вас последняя версия.')}</Text>
          )}
        </View>

        {/* Group brings its own outer margins; the cards here already sit in a padded column. */}
        <View style={{ marginHorizontal: -spacing.md, marginTop: -(spacing.lg - 4) }}>
        <Group footer={tr('После обновления при первом запуске приложение покажет, что изменилось.')} colors={colors}>
          <Row icon="auto-awesome" tint="#BF5AF2" label={tr('Показывать «Что нового»')} toggle={whatsNew}
            onToggle={v => updateSettings({ whatsNewEnabled: v })} colors={colors} last />
        </Group>
        </View>

        {list === null && <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.lg }} />}
        {!!error && (
          <TouchableOpacity onPress={load}>
            <Text style={styles.error}>{tr('Не удалось загрузить список: {v0}. Нажмите, чтобы повторить.', { v0: error })}</Text>
          </TouchableOpacity>
        )}
        {list?.map(r => {
          const installed = r.version === APP_VERSION;
          const fresh = isNewer(r.version, APP_VERSION);
          return (
            <View key={r.version} style={[styles.card, installed && styles.cardInstalled]}>
              <View style={styles.row}>
                <Text style={styles.version}>{tr('Версия {version}', { version: r.version })}</Text>
                {installed && <Text style={styles.badge}>{tr('установлена')}</Text>}
                {fresh && <Text style={[styles.badge, styles.badgeNew]}>{tr('новая')}</Text>}
              </View>
              {!!r.date && <Text style={styles.muted}>{dateText(r.date)}</Text>}
              {(lines(r.notes).length ? lines(r.notes) : [tr('Исправления и улучшения.')]).map((l, i) => (
                <Text key={i} style={styles.note}>{l}</Text>
              ))}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: ColorPalette) => StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.xl, padding: spacing.md, gap: spacing.xs },
  cardInstalled: { borderWidth: 1.5, borderColor: colors.primary },
  current: { ...T.headline, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  version: { ...T.headline, color: colors.text },
  badge: { ...T.caption, color: colors.primary, backgroundColor: colors.primaryBg, borderRadius: radius.round, paddingHorizontal: spacing.sm, paddingVertical: 2, overflow: 'hidden' },
  badgeNew: { color: '#fff', backgroundColor: colors.primary },
  muted: { ...T.footnote, color: colors.textSecondary },
  note: { ...T.subhead, color: colors.text, marginTop: 2 },
  error: { ...T.footnote, color: colors.expense, textAlign: 'center' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: spacing.sm + 4, marginTop: spacing.sm },
  btnText: { ...T.headline, color: '#fff' },
});
