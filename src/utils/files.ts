// Saving and opening binary files (Excel) on the phone and on the desktop.
import { Platform } from 'react-native';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Hands a file to the user: on the phone the share sheet opens (save to Files, send to messenger,
 * open in Excel); on the desktop the file is downloaded.
 */
export async function saveBinary(bytes: Uint8Array, filename: string, mime = XLSX_MIME): Promise<void> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const { File, Paths } = require('expo-file-system');
  const Sharing = require('expo-sharing');
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  await file.write(bytes);
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: filename, UTI: 'org.openxmlformats.spreadsheetml.sheet' });
}

/** Lets the user pick an Excel file and returns its bytes, or null if they cancelled. */
export async function pickExcelFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
  const DocumentPicker = require('expo-document-picker');
  const res = await DocumentPicker.getDocumentAsync({
    type: Platform.OS === 'web' ? '.xlsx' : [XLSX_MIME, 'application/octet-stream', 'application/vnd.ms-excel'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];
  if (Platform.OS === 'web') {
    const blob: Blob = asset.file ?? await (await fetch(asset.uri)).blob();
    return { name: asset.name, bytes: new Uint8Array(await blob.arrayBuffer()) };
  }
  const { File } = require('expo-file-system');
  return { name: asset.name, bytes: await new File(asset.uri).bytes() };
}

/** Lets the user pick a text file (.json or .txt) and returns its text, or null if they cancelled. */
export async function pickTextFile(): Promise<{ name: string; text: string } | null> {
  const DocumentPicker = require('expo-document-picker');
  const res = await DocumentPicker.getDocumentAsync({
    type: Platform.OS === 'web' ? '.json,.txt,application/json,text/plain' : ['application/json', 'text/plain', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];
  if (Platform.OS === 'web') {
    const blob: Blob = asset.file ?? await (await fetch(asset.uri)).blob();
    return { name: asset.name, text: await blob.text() };
  }
  const { File } = require('expo-file-system');
  return { name: asset.name, text: await new File(asset.uri).text() };
}
