import React from 'react';
import { MaterialIcons } from '@expo/vector-icons';
import { Account } from '../types';
import { useColors } from '../theme/ThemeContext';
import { useSharedStore } from '../sync/shared';
import { tr, localeTag } from '../i18n';

/** A cloud next to a shared account's name: synced, syncing, offline or failed. */
export function SharedBadge({ account, size = 16 }: { account: Account; size?: number }) {
  const colors = useColors();
  const state = useSharedStore(s => s.state);
  const user = useSharedStore(s => s.user);
  if (!account.shared) return null;
  const s = !user ? 'offline' : state ?? 'syncing';
  const icon = s === 'synced' ? 'cloud-done' : s === 'syncing' ? 'cloud-sync' : s === 'offline' ? 'cloud-off' : 'error-outline';
  const color = s === 'synced' ? colors.income : s === 'error' ? colors.expense : colors.textTertiary;
  return <MaterialIcons name={icon as any} size={size} color={color} accessibilityLabel={sharedStatusText()} />;
}

export function sharedStatusText(): string {
  const { state, syncedAt, user, error } = useSharedStore.getState();
  if (!user) return tr('Совместный счёт: войдите через Google в «Совместных счетах»');
  if (state === 'syncing') return tr('Синхронизация…');
  if (state === 'offline') return tr('Нет связи — изменения отправятся, когда появится интернет');
  if (state === 'error') return tr('Ошибка синхронизации: {v0}', { v0: error ?? '' });
  if (syncedAt) {
    const time = new Date(syncedAt).toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' });
    return tr('Синхронизировано в {time}', { time });
  }
  return tr('Синхронизировано');
}
