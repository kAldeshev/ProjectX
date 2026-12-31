import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { Text } from './AppText';
import { Alert } from './AppAlert';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, type as T } from '../theme';
import { BackupFile, listBackups, pickBackupFile, readBackupFile } from '../utils/backup';
import { recoverUnread } from '../utils/recovery';
import { localeTag, tr } from '../i18n';

const when = (d: Date) => d.toLocaleString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Shown instead of the app when its saved data could not be read, so that nothing is written over it. */
export function StorageRecovery({ onRetry, onRecovered }: { onRetry: () => Promise<void>; onRecovered: () => Promise<void> }) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [busy, setBusy] = useState(false);
  const copies = useMemo(() => listBackups(), []);

  const run = async (job: () => Promise<unknown>) => {
    setBusy(true);
    try { await job(); } catch (e: any) { Alert.alert(tr('Не удалось'), String(e?.message ?? e)); } finally { setBusy(false); }
  };
  const recover = (file: BackupFile | null) => run(async () => { await recoverUnread(file); await onRecovered(); });

  const confirm = (file: BackupFile) => Alert.alert(
    tr('Восстановить копию?'),
    tr('Копия от {v0}: операций {transactions}, счетов {accounts}.\n\n', { v0: when(new Date(file.createdAt)), transactions: file.counts.transactions, accounts: file.counts.accounts }).trim(),
    [{ text: tr('Отмена'), style: 'cancel' }, { text: tr('Восстановить'), onPress: () => { recover(file); } }],
  );
  const goOn = () => Alert.alert(
    tr('Продолжить без копии?'),
    tr('Данные, которые не прочитались, на этом устройстве пропадут. С компьютера и из совместных счетов они загрузятся снова, если связь настроена.'),
    [{ text: tr('Отмена'), style: 'cancel' }, { text: tr('Продолжить'), style: 'destructive', onPress: () => { recover(null); } }],
  );

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <MaterialIcons name="error-outline" size={44} color={colors.expense} />
        <Text style={styles.title}>{tr('Не удалось прочитать данные')}</Text>
        <Text style={styles.text}>{tr('Записи на устройстве не изменены. Попробуйте ещё раз. Если не поможет, восстановите данные из резервной копии.')}</Text>
        {busy ? <ActivityIndicator color={colors.primary} style={{ margin: spacing.lg }} /> : (
          <>
            <TouchableOpacity style={styles.main} onPress={() => run(onRetry)} accessibilityRole="button">
              <Text style={styles.mainText}>{tr('Повторить')}</Text>
            </TouchableOpacity>
            {copies.length > 0 && <Text style={styles.head}>{tr('Резервные копии')}</Text>}
            {copies.map(c => (
              <TouchableOpacity key={c.uri} style={styles.row} accessibilityRole="button"
                onPress={() => run(async () => confirm(await readBackupFile(c.uri)))}>
                <Text style={styles.rowText}>{when(c.date)}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={styles.link} accessibilityRole="button"
              onPress={() => run(async () => { const f = await pickBackupFile(); if (f) confirm(f); })}>
              <Text style={styles.linkText}>{tr('Восстановить из файла')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.link} onPress={goOn} accessibilityRole="button">
              <Text style={[styles.linkText, { color: colors.expense }]}>{tr('Продолжить без копии')}</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
    title: { ...T.title3, color: colors.text, textAlign: 'center' },
    text: { ...T.subhead, color: colors.textSecondary, textAlign: 'center' },
    main: { alignSelf: 'stretch', alignItems: 'center', padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.primary },
    mainText: { ...T.headline, color: '#fff' },
    head: { ...T.subhead, color: colors.textSecondary, alignSelf: 'flex-start', marginTop: spacing.md },
    row: { alignSelf: 'stretch', padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
    rowText: { ...T.subhead, color: colors.text },
    link: { padding: spacing.sm },
    linkText: { ...T.subhead, fontWeight: '600', color: colors.primary },
  });
}
