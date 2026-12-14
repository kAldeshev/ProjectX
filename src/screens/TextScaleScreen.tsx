import React, { useMemo } from 'react';
import { View, ScrollView, StyleSheet, Switch } from 'react-native';
import { Text } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { SettingsHeader } from '../components/SettingsList';
import { StepSlider } from '../components/StepSlider';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { useSettingsStore } from '../store/useSettingsStore';
import { SCALE_STEPS, SCALE_SECTIONS, stepIndex, FixedScale } from '../theme/textScale';
import { tr } from '../i18n';

/** Settings → «Масштаб текста»: one slider for the whole app, or one per section. */
export function TextScaleScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const settings = useSettingsStore(s => s.settings);
  const update = useSettingsStore(s => s.update);
  const sections = settings.uiScaleSections ?? {};
  const perSection = Object.keys(sections).length > 0;
  const globalIdx = stepIndex(settings.uiScale);
  const labels = SCALE_STEPS.map(s => tr(s.label));

  const setGlobal = (i: number) => update({ uiScale: SCALE_STEPS[i].value });
  // Read the sections from the store at the moment of the change, so the other sliders keep their sizes.
  const setSection = (key: string, i: number) => {
    const cur = useSettingsStore.getState().settings;
    const fallback = cur.uiScale ?? 1;
    const base = Object.fromEntries(SCALE_SECTIONS.map(s => [s.key, cur.uiScaleSections?.[s.key as keyof typeof sections] ?? fallback]));
    update({ uiScaleSections: { ...base, [key]: SCALE_STEPS[i].value } });
  };
  const togglePer = (on: boolean) => update({
    uiScaleSections: on ? Object.fromEntries(SCALE_SECTIONS.map(s => [s.key, SCALE_STEPS[globalIdx].value])) : {},
  });

  const preview = (i: number) => (
    <FixedScale value={SCALE_STEPS[i].value}>
      <View style={styles.preview}>
        <Text style={styles.pTitle}>{tr('Кофе')}</Text>
        <Text style={styles.pSub}>{tr('Карта')} · {tr('Еда')}</Text>
      </View>
    </FixedScale>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Масштаб текста')} colors={colors} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }}>
        <View style={styles.card}>
          <Text style={styles.label}>{perSection ? tr('По умолчанию') : tr('Во всём приложении')}</Text>
          <StepSlider steps={SCALE_STEPS.length} value={globalIdx} onChange={setGlobal} labels={labels} />
          {!perSection && preview(globalIdx)}
        </View>

        <View style={[styles.card, styles.row]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.text}>{tr('Настроить для каждого раздела')}</Text>
            <Text style={styles.hint}>{tr('Операции, Аналитика, Счета и Настройки — каждый со своим размером')}</Text>
          </View>
          <Switch value={perSection} onValueChange={togglePer} trackColor={{ true: colors.primary, false: colors.border }} thumbColor={colors.white} />
        </View>

        {perSection && SCALE_SECTIONS.map(s => {
          const idx = stepIndex(sections[s.key] ?? settings.uiScale);
          return (
            <View key={s.key} style={styles.card}>
              <Text style={styles.text}>{tr(s.label)}</Text>
              <Text style={styles.hint}>{tr(s.hint)}</Text>
              <StepSlider steps={SCALE_STEPS.length} value={idx} onChange={i => setSection(s.key, i)} labels={labels} />
              {preview(idx)}
            </View>
          );
        })}

        <Text style={styles.hint}>{tr('Форма новой операции всегда показывается обычным размером.')}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    label: { ...T.sectionHeader, color: colors.textSecondary, marginBottom: spacing.xs },
    text: { fontSize: fontSize.md, color: colors.text, fontWeight: '600' },
    hint: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: 2, marginBottom: spacing.xs },
    preview: { marginTop: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface },
    pTitle: { fontSize: 16, color: colors.text },
    pSub: { fontSize: fontSize.sm, color: colors.textSecondary },
  });
}
