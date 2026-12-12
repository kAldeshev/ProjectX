import { Platform, Share } from 'react-native';
import { Transaction } from '../types';
import { getCategoryById } from '../data/categories';
import { format } from 'date-fns';
import { tr } from '../i18n';

function escapeCsv(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

// Desktop has no share sheet, so the text is saved as a file instead.
async function shareOrDownload(text: string, filename: string, mime: string) {
  if (Platform.OS !== 'web') {
    await Share.share({ message: text, title: filename });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export async function exportCsv(transactions: Transaction[], currencySymbol: string): Promise<void> {
  const header = [tr('Дата'), tr('Тип'), tr('Категория'), tr('Сумма'), tr('Счёт'), tr('Заметка')].join(',');
  const rows = [...transactions]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(t => {
      const cat = getCategoryById(t.categoryId);
      return [
        escapeCsv(t.date),
        escapeCsv(t.type === 'income' ? tr('Доход') : t.type === 'adjustment' ? tr('Корректировка') : t.type === 'transfer' ? tr('Перевод') : tr('Расход')),
        escapeCsv(cat?.name ?? t.categoryId),
        escapeCsv(t.amount),
        escapeCsv(t.accountId),
        escapeCsv(t.note ?? ''),
      ].join(',');
    });

  const csv = [header, ...rows].join('\n');
  const dateStr = format(new Date(), 'yyyy-MM-dd');

  // BOM so Excel opens Cyrillic text correctly.
  await shareOrDownload(Platform.OS === 'web' ? `﻿${csv}` : csv, `money_manager_${dateStr}.csv`, 'text/csv;charset=utf-8');
}

export async function exportBackup(transactions: Transaction[], accounts: any[]): Promise<void> {
  const data = JSON.stringify({ transactions, accounts, exportedAt: new Date().toISOString() }, null, 2);
  await shareOrDownload(data, `money_manager_backup_${format(new Date(), 'yyyy-MM-dd')}.json`, 'application/json');
}
