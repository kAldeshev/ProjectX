import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet, Platform, ActivityIndicator, Modal } from 'react-native';
import { Text } from '../components/AppText';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { Group, Row, SettingsHeader } from '../components/SettingsList';
import { Alert } from '../components/AppAlert';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, type as T } from '../theme';
import { haptic } from '../utils/haptics';
import { BackupSettings } from '../types';
import {
  BackupEntry, BackupFile, DEFAULT_BACKUP, FREQUENCY_LABEL, createBackup, deleteBackup, formatSize,
  listBackups, downloadBackupText, pickBackupFile, pickBackupFolder, readBackupFile, restoreBackup, shareBackup, useBackupStatus,
} from '../utils/backup';
import { parseBackup } from '../utils/backup';
import { DriveFile, connectDrive, disconnectDrive, downloadDriveFile, driveErrorText, driveSupported, listDriveBackups } from '../utils/gdrive';
import { tr, localeTag } from '../i18n';

const KEEP_OPTIONS = [3, 7, 14, 30];
const isNative = Platform.OS !== 'web';
const fmt = (d: Date) => d.toLocaleString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Automatic backups: how often, how many to keep, where; and restoring from a copy. */
export function BackupScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const settings = useSettingsStore(s => s.settings);
  const update = useSettingsStore(s => s.update);
  const b: BackupSettings = settings.backup ?? DEFAULT_BACKUP;
  const { lastAt, folderError, driveAt, driveError, driveBusy } = useBackupStatus();
  const [driveFiles, setDriveFiles] = useState<DriveFile[] | null>(null);
  const [entries, setEntries] = useState<BackupEntry[]>([]);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => setEntries(listBackups()), []);
  useEffect(refresh, [refresh]);

  const save = (patch: Partial<BackupSettings>) => update({ backup: { ...b, ...patch } });

  const makeNow = async () => {
    setBusy(true);
    try {
      await createBackup('manual');
      haptic.success();
      refresh();
      if (!isNative) Alert.alert(tr('Готово'), tr('Файл резервной копии скачан.'));
    } catch (e: any) {
      Alert.alert(tr('Не удалось'), String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const confirmRestore = (file: BackupFile) => {
    Alert.alert(
      tr('Восстановить копию?'),
      tr('Копия от {v0}: операций {transactions}, счетов {accounts}.\n\n', { v0: fmt(new Date(file.createdAt)), transactions: file.counts.transactions, accounts: file.counts.accounts }) +
      tr('Текущие данные на этом устройстве будут заменены. Перед этим мы сохраним их отдельной копией, ') +
      tr('так что восстановление можно отменить. При связи с ПК восстановленные данные заменят данные и там.') +
      (useAccountsStore.getState().accounts.some(a => a.shared) ? '\n\n' + tr('Совместные счета и их операции останутся как есть.') : ''),
      [
        { text: tr('Отмена'), style: 'cancel' },
        {
          text: tr('Восстановить'), style: 'destructive', onPress: async () => {
            setBusy(true);
            try {
              if (isNative) await createBackup('before_restore');
              restoreBackup(file);
              haptic.success();
              refresh();
              Alert.alert(tr('Готово'), tr('Данные восстановлены.'));
            } catch (e: any) {
              Alert.alert(tr('Не удалось'), String(e?.message ?? e));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const openEntry = (e: BackupEntry) => {
    Alert.alert(fmt(e.date), formatSize(e.size), [
      { text: tr('Восстановить'), onPress: async () => {
        try { confirmRestore(await readBackupFile(e.uri)); } catch (err: any) { Alert.alert(tr('Не удалось'), String(err?.message ?? err)); }
      } },
      { text: tr('Отправить .json'), onPress: () => shareBackup(e.uri).catch(() => {}) },
      { text: tr('Отправить .txt'), onPress: () => shareBackup(e.uri, true).catch(() => {}) },
      { text: tr('Удалить'), style: 'destructive', onPress: () => { deleteBackup(e.uri); refresh(); } },
      { text: tr('Закрыть'), style: 'cancel' },
    ]);
  };

  const fromFile = async () => {
    try {
      const file = await pickBackupFile();
      if (file) confirmRestore(file);
    } catch (e: any) {
      Alert.alert(tr('Не удалось'), String(e?.message ?? e));
    }
  };

  const linkDrive = async () => {
    setBusy(true);
    try {
      const email = await connectDrive();
      if (!email) return;
      save({ drive: { email } });
      useBackupStatus.setState({ driveError: null });
      haptic.success();
      // The first copy goes up right away, so the user sees it in the Drive.
      await createBackup('manual');
      refresh();
    } catch (e) {
      Alert.alert(tr('Google Диск'), driveErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const unlinkDrive = () => {
    Alert.alert(tr('Отключить Google Диск?'), tr('Копии, которые уже лежат на Диске, останутся там. Новые загружаться не будут.'), [
      { text: tr('Отмена'), style: 'cancel' },
      { text: tr('Отключить'), style: 'destructive', onPress: async () => {
        await disconnectDrive();
        save({ drive: undefined });
        useBackupStatus.setState({ driveError: null, driveAt: null });
      } },
    ]);
  };

  const openDriveList = async () => {
    setBusy(true);
    try {
      const { files, folderId } = await listDriveBackups(b.drive?.folderId);
      if (b.drive && b.drive.folderId !== folderId) save({ drive: { ...b.drive, folderId } });
      setDriveFiles(files);
    } catch (e) {
      Alert.alert(tr('Google Диск'), driveErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const restoreFromDrive = async (f: DriveFile) => {
    setDriveFiles(null);
    setBusy(true);
    try {
      confirmRestore(parseBackup(await downloadDriveFile(f.id)));
    } catch (e: any) {
      Alert.alert(tr('Не удалось'), driveErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const chooseFolder = async () => {
    const folder = await pickBackupFolder();
    if (folder) {
      save({ folderUri: folder.uri, folderName: folder.name });
      useBackupStatus.setState({ folderError: null });
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Резервные копии')} colors={colors} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }} showsVerticalScrollIndicator={false}>
        {isNative && (
          <>
            <Group
              footer={b.enabled
                ? tr('Копия делается при открытии приложения, если с прошлой прошло достаточно времени.{v0}', { v0: lastAt ? tr(' Последняя: {v0}.', { v0: fmt(new Date(lastAt)) }) : '' })
                : tr('Без копий данные пропадут вместе с телефоном.')}
              colors={colors}
            >
              <Row icon="backup" tint="#30D158" label={tr('Автоматические копии')} toggle={b.enabled} onToggle={v => save({ enabled: v })} colors={colors} last />
            </Group>

            {b.enabled && (
              <View style={styles.block}>
                <Text style={styles.blockTitle}>{tr('КАК ЧАСТО')}</Text>
                <View style={styles.chips}>
                  {(Object.keys(FREQUENCY_LABEL) as BackupSettings['frequency'][]).map(f => (
                    <Chip key={f} label={tr(FREQUENCY_LABEL[f])} active={b.frequency === f} onPress={() => save({ frequency: f })} styles={styles} />
                  ))}
                </View>
                <Text style={[styles.blockTitle, { marginTop: spacing.md }]}>{tr('СКОЛЬКО ХРАНИТЬ')}</Text>
                <View style={styles.chips}>
                  {KEEP_OPTIONS.map(n => (
                    <Chip key={n} label={tr('{n} копий', { n })} active={b.keep === n} onPress={() => save({ keep: n })} styles={styles} />
                  ))}
                </View>
                <Text style={styles.blockHint}>{tr('Сколько последних автоматических копий хранить. Когда появляется новая, самая старая удаляется.')}</Text>
              </View>
            )}

            {Platform.OS === 'android' && (
              <Group
                footer={folderError ?? (b.folderUri
                  ? tr('Копии сохраняются в эту папку. Её видно в «Файлах» телефона, и копии останутся, даже если удалить приложение.')
                  : tr('Копии хранятся в памяти приложения и удалятся вместе с ним. Выберите папку, например «Загрузки» или карту памяти, чтобы они хранились там.'))}
                colors={colors}
              >
                <Row icon="folder" tint="#0A84FF" label={tr('Папка для копий')} value={b.folderName ?? tr('Память приложения')} onPress={chooseFolder} colors={colors} last={!b.folderUri} />
                {b.folderUri && (
                  <Row icon="phone-android" tint="#8E8E93" label={tr('Хранить в памяти приложения')} onPress={() => save({ folderUri: undefined, folderName: undefined })} colors={colors} last />
                )}
              </Group>
            )}
          </>
        )}

        {driveSupported && (
          <Group
            footer={driveError
              ?? (driveBusy ? tr('Загружаем копию на Google Диск…')
                : b.drive
                  ? tr('Каждая копия загружается в папку «MoneyDaily backups» на Google Диске, хранится столько же копий, сколько на телефоне.{v0}', { v0: driveAt ? tr(' Последняя загрузка: {v0}.', { v0: fmt(new Date(driveAt)) }) : '' })
                  : tr('Войдите через Google, и копии будут сами загружаться на ваш Google Диск, даже без его приложения на телефоне. Восстановить их можно прямо отсюда, например на новом телефоне. Приложение видит только свои файлы на Диске.'))}
            colors={colors}
          >
            {b.drive ? (
              <>
                <Row icon="cloud-done" tint="#34A853" label={tr('Google Диск')} value={b.drive.email} colors={colors} />
                <Row icon="cloud-download" tint="#4285F4" label={tr('Восстановить с Google Диска')} onPress={openDriveList} colors={colors} />
                <Row icon="cloud-off" tint="#8E8E93" label={tr('Отключить Google Диск')} onPress={unlinkDrive} colors={colors} last />
              </>
            ) : (
              <Row icon="cloud-upload" tint="#34A853" label={tr('Подключить Google Диск')} onPress={linkDrive} colors={colors} last />
            )}
          </Group>
        )}

        <Group footer={isNative ? undefined : tr('Файл скачается на компьютер. Восстановить его можно здесь же или на телефоне.')} colors={colors}>
          <Row icon="save" tint="#5E5CE6" label={isNative ? tr('Сделать копию сейчас') : tr('Скачать копию (.json)')} onPress={makeNow} colors={colors} />
          {!isNative && <Row icon="description" tint="#64D2FF" label={tr('Скачать копию (.txt)')} onPress={() => downloadBackupText().catch(() => {})} colors={colors} />}
          <Row icon="restore" tint="#FF9F0A" label={tr('Восстановить из файла')} onPress={fromFile} colors={colors} last />
        </Group>

        {isNative && (
          <View style={styles.block}>
            <Text style={styles.blockTitle}>{tr('КОПИИ НА ТЕЛЕФОНЕ')}</Text>
            {entries.length === 0 ? (
              <Text style={styles.empty}>{tr('Пока нет копий')}</Text>
            ) : (
              <View style={styles.list}>
                {entries.map((e, i) => (
                  <TouchableOpacity key={e.uri} style={[styles.item, i < entries.length - 1 && styles.itemSep]} onPress={() => openEntry(e)}>
                    <MaterialIcons name={e.auto ? 'schedule' : 'save'} size={18} color={colors.textSecondary} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{fmt(e.date)}</Text>
                      <Text style={styles.itemSub}>
                        {e.name.includes('_before_restore') ? tr('перед восстановлением') : e.auto ? tr('автоматическая') : tr('вручную')} · {formatSize(e.size)}
                      </Text>
                    </View>
                    <MaterialIcons name="chevron-right" size={22} color={colors.textTertiary} />
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <Text style={styles.note}>{tr('Копии вручную и перед восстановлением не удаляются автоматически. Нажмите на копию, чтобы отправить её как .json или .txt. Восстановить можно из файла любого из этих форматов. Фото чеков в копию не входят.')}</Text>
          </View>
        )}
      </ScrollView>
      <Modal visible={driveFiles !== null} transparent animationType="fade" onRequestClose={() => setDriveFiles(null)}>
        <TouchableOpacity style={styles.busy} activeOpacity={1} onPress={() => setDriveFiles(null)}>
          <View style={styles.driveBox} onStartShouldSetResponder={() => true}>
            <Text style={styles.driveTitle}>{tr('Копии на Google Диске')}</Text>
            {driveFiles && driveFiles.length === 0 && <Text style={styles.empty}>{tr('Пока нет копий')}</Text>}
            <ScrollView style={{ maxHeight: 420 }}>
              {(driveFiles ?? []).map((f, i) => (
                <TouchableOpacity key={f.id} style={[styles.item, i < (driveFiles?.length ?? 0) - 1 && styles.itemSep]} onPress={() => restoreFromDrive(f)}>
                  <MaterialIcons name={/_manual/.test(f.name) ? 'save' : 'schedule'} size={18} color={colors.textSecondary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{fmt(new Date(f.createdTime))}</Text>
                    <Text style={styles.itemSub}>{formatSize(f.size)}</Text>
                  </View>
                  <MaterialIcons name="restore" size={20} color={colors.primary} />
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity style={styles.driveClose} onPress={() => setDriveFiles(null)}>
              <Text style={{ color: colors.primary, fontWeight: '600' }}>{tr('Закрыть')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
      {busy && (
        <View style={styles.busy}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      )}
    </SafeAreaView>
  );
}

function Chip({ label, active, onPress, styles }: { label: string; active: boolean; onPress: () => void; styles: ReturnType<typeof makeStyles> }) {
  return (
    <TouchableOpacity style={[styles.chip, active && styles.chipActive]} onPress={() => { haptic.selection(); onPress(); }}
      accessibilityRole="radio" accessibilityState={{ selected: active }}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    block: { marginTop: spacing.lg, marginHorizontal: spacing.md, paddingHorizontal: spacing.md },
    blockTitle: { ...T.sectionHeader, color: colors.textSecondary, marginBottom: spacing.sm },
    blockHint: { ...T.footnote, color: colors.textSecondary, marginTop: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.round, backgroundColor: colors.card },
    chipActive: { backgroundColor: colors.primary },
    chipText: { ...T.subhead, color: colors.text },
    chipTextActive: { color: colors.white, fontWeight: '600' },
    list: { backgroundColor: colors.card, borderRadius: radius.lg, marginHorizontal: -spacing.md },
    item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: 10 },
    itemSep: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    itemTitle: { ...T.subhead, color: colors.text },
    itemSub: { ...T.footnote, color: colors.textSecondary, marginTop: 2 },
    empty: { ...T.subhead, color: colors.textSecondary },
    note: { ...T.footnote, color: colors.textTertiary, marginTop: spacing.sm },
    driveBox: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.md, width: 360, maxWidth: '92%' },
    driveTitle: { ...T.headline, color: colors.text, textAlign: 'center', marginBottom: spacing.sm },
    driveClose: { alignItems: 'center', paddingVertical: spacing.md },
    busy: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center' },
  });
}
