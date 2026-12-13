import React, { useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useSettingsStore } from '../store/useSettingsStore';
import { Group, Row, SettingsHeader } from '../components/SettingsList';
import { Alert } from '../components/AppAlert';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, type as T } from '../theme';
import { haptic } from '../utils/haptics';
import { applyReminders, requestReminderPermission, DEFAULT_REMINDER } from '../utils/reminders';
import { tr } from '../i18n';
import { weekdayNames } from '../utils/dateUtils';
import { ReminderSettings } from '../types';

const DAYS = [
  { n: 1, label: 'Пн' }, { n: 2, label: 'Вт' }, { n: 3, label: 'Ср' }, { n: 4, label: 'Чт' },
  { n: 5, label: 'Пт' }, { n: 6, label: 'Сб' }, { n: 7, label: 'Вс' },
];

const PRESETS: { label: string; days: number[] }[] = [
  { label: 'Каждый день', days: [1, 2, 3, 4, 5, 6, 7] },
  { label: 'По будням', days: [1, 2, 3, 4, 5] },
];

const pad = (n: number) => String(n).padStart(2, '0');

/** How often and when to be reminded to record the day's spending. */
export function RemindersScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const settings = useSettingsStore(s => s.settings);
  const update = useSettingsStore(s => s.update);
  const r: ReminderSettings = settings.reminder ?? DEFAULT_REMINDER;
  const [timeOpen, setTimeOpen] = useState(false);

  const save = (next: ReminderSettings) => {
    update({ reminder: next });
    applyReminders(next).catch(e => Alert.alert(tr('Напоминания'), tr('Не удалось настроить: {v0}', { v0: e?.message ?? e })));
  };

  const toggle = async (on: boolean) => {
    if (on && !(await requestReminderPermission())) {
      Alert.alert(tr('Нет разрешения'), tr('Разрешите уведомления для MoneyControl в настройках телефона, чтобы получать напоминания.'));
      return;
    }
    save({ ...r, enabled: on });
  };

  const toggleDay = (n: number) => {
    haptic.selection();
    const days = r.days.includes(n) ? r.days.filter(d => d !== n) : [...r.days, n].sort();
    save({ ...r, days });
  };

  const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every(d => b.includes(d));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Напоминания')} colors={colors} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }} showsVerticalScrollIndicator={false}>
        <Group footer={tr('Уведомление напомнит внести траты за день. Работает без интернета.')} colors={colors}>
          <Row icon="notifications" tint="#FF453A" label={tr('Напоминать')} toggle={r.enabled} onToggle={toggle} colors={colors} last={!r.enabled} />
          {r.enabled && (
            <Row icon="schedule" tint="#0A84FF" label={tr('Время')} value={`${pad(r.hour)}:${pad(r.minute)}`} onPress={() => setTimeOpen(true)} colors={colors} last />
          )}
        </Group>

        {r.enabled && (
          <View style={styles.block}>
            <Text style={styles.blockTitle}>{tr('КАК ЧАСТО')}</Text>
            <View style={styles.presetRow}>
              {PRESETS.map(p => {
                const active = sameDays(r.days, p.days);
                return (
                  <TouchableOpacity key={p.label} style={[styles.chip, active && styles.chipActive]} onPress={() => { haptic.selection(); save({ ...r, days: p.days }); }}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{tr(p.label)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={[styles.blockTitle, { marginTop: spacing.md }]}>{tr('ИЛИ ВЫБЕРИТЕ ДНИ')}</Text>
            <View style={styles.daysRow}>
              {DAYS.map(d => {
                const active = r.days.includes(d.n);
                return (
                  <TouchableOpacity key={d.n} style={[styles.day, active && styles.chipActive]} onPress={() => toggleDay(d.n)}
                    accessibilityRole="checkbox" accessibilityState={{ checked: active }}>
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{weekdayNames()[d.n - 1]}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {r.days.length === 0 && <Text style={styles.warn}>{tr('Не выбран ни один день — напоминаний не будет.')}</Text>}
          </View>
        )}
      </ScrollView>

      {timeOpen && (
        <DateTimePicker
          // Today's date, not a fixed old one: the time zone of a past year can differ (Kazakhstan moved
          // from UTC+6 to UTC+5 in 2024), and the picker then showed and saved the time an hour off.
          value={(() => { const d = new Date(); d.setHours(r.hour, r.minute, 0, 0); return d; })()}
          mode="time"
          is24Hour
          display="default"
          onChange={(_, d) => {
            setTimeOpen(false);
            if (d) save({ ...r, hour: d.getHours(), minute: d.getMinutes() });
          }}
        />
      )}
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    block: { marginTop: spacing.lg, marginHorizontal: spacing.md, paddingHorizontal: spacing.md },
    blockTitle: { ...T.sectionHeader, color: colors.textSecondary, marginBottom: spacing.sm },
    presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    daysRow: { flexDirection: 'row', justifyContent: 'space-between' },
    chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.round, backgroundColor: colors.card },
    day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
    chipActive: { backgroundColor: colors.primary },
    chipText: { ...T.subhead, color: colors.text },
    chipTextActive: { color: colors.white, fontWeight: '600' },
    warn: { ...T.footnote, color: colors.expense, marginTop: spacing.sm },
  });
}
