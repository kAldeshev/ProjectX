import React, { useMemo } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { useTextScale } from '../theme/textScale';
import { MaterialIcons } from '@expo/vector-icons';
import { Transaction } from '../types';
import { getCategoryById } from '../data/categories';
import { useAccountsStore } from '../store/useAccountsStore';
import { txAccountName } from '../utils/accountNames';
import { useSettingsStore } from '../store/useSettingsStore';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { fontSize, spacing, type } from '../theme';
import { formatAmount } from '../utils/formatters';
import { withSymbol } from '../utils/currency';
import { isDebtAccount } from '../utils/debts';
import { tr } from '../i18n';

interface Props {
  transaction: Transaction;
  onPress: () => void;
  /** The account whose page lists the operation: its transfers show as money in or out. */
  accountId?: string;
  /** Long press starts choosing several operations. */
  onLongPress?: () => void;
  /** While choosing operations: whether this one is chosen (undefined: not choosing). */
  selected?: boolean;
}

/** Choosing operations starts a little sooner than the system's half a second. */
const LONG_PRESS_MS = 300;

export function TransactionItem({ transaction, onPress, accountId, onLongPress, selected }: Props) {
  const settings = useSettingsStore(s => s.settings);
  const colors = useColors();
  // Text sizes follow the text-size setting by themselves (AppText); the icon and row height follow too.
  const scale = useTextScale();

  const category = getCategoryById(transaction.categoryId);
  const accounts = useAccountsStore(s => s.accounts);
  const accountName = txAccountName(transaction, accounts);

  const isIncome = transaction.type === 'income';
  const isTransfer = transaction.type === 'transfer';
  // A refund is an expense that brings money back: shown green with a plus.
  const isRefund = !!transaction.isRefund;
  // A balance correction outside the totals: neutral colour, its own sign.
  const isAdjustment = transaction.type === 'adjustment';
  // On an account's page a transfer is money coming in (blue, plus) or going out (red, minus).
  // Not on a «Долг» account: lending or getting money back only moves it, so no sign there.
  const received = isTransfer && !!accountId && transaction.toAccountId === accountId && transaction.accountId !== accountId;
  const signed = !!accountId && !isDebtAccount(accounts.find(a => a.id === accountId));
  const incoming = signed && received;
  const outgoing = signed && isTransfer && transaction.accountId === accountId && transaction.toAccountId !== accountId;
  const amtColor = incoming ? colors.income : outgoing ? colors.expense
    : isTransfer || isAdjustment ? colors.transfer : isIncome || isRefund ? colors.income : colors.expense;
  const prefix = incoming ? '+' : outgoing ? '-'
    : isTransfer ? '' : isAdjustment ? (transaction.amount > 0 ? '+' : '-') : isIncome || isRefund ? '+' : '-';
  // Money coming in is shown as the receiving account got it, in its currency.
  const shown = received
    ? { amount: transaction.toAmount ?? transaction.amount, currency: accounts.find(a => a.id === accountId)?.currency }
    : { amount: transaction.amount, currency: transaction.currency };

  const parentCat = category?.parentId ? getCategoryById(category.parentId) : undefined;

  let title: string;
  let subcategoryName: string | undefined;
  let subtitle: string;

  if (isTransfer) {
    title = `${accountName ?? '?'} → ${txAccountName(transaction, accounts, true) ?? '?'}`;
    subtitle = [transaction.person, transaction.note].filter(Boolean).join(' · ') || tr('Перевод');
  } else {
    if (parentCat) {
      title = parentCat.name;
      subcategoryName = category?.name;
    } else {
      title = category?.name ?? '—';
      subcategoryName = undefined;
    }
    const parts = [isRefund && !transaction.note?.startsWith(tr('Возврат')) ? tr('Возврат') : '', accountName, transaction.person, transaction.note].filter(Boolean);
    subtitle = parts.join(' · ') || '—';
  }

  const styles = useMemo(() => makeStyles(scale, colors), [scale, colors]);

  return (
    <TouchableOpacity style={[styles.row, selected && { backgroundColor: colors.primary + '1F' }]} onPress={onPress} onLongPress={onLongPress} delayLongPress={LONG_PRESS_MS}
      activeOpacity={0.6} accessibilityState={selected === undefined ? undefined : { selected }}>
      {selected !== undefined && (
        <MaterialIcons name={selected ? 'check-circle' : 'radio-button-unchecked'} size={Math.round(22 * scale)}
          color={selected ? colors.primary : colors.textTertiary} />
      )}
      <View style={[styles.icon, { backgroundColor: isTransfer ? colors.transfer : (parentCat?.color ?? category?.color ?? colors.textTertiary) }]}>
        <MaterialIcons
          name={(isTransfer ? 'swap-horiz' : (category?.icon ?? parentCat?.icon ?? 'label')) as any}
          size={Math.round(17 * scale)}
          color="#FFFFFF"
        />
      </View>
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {subcategoryName ? (
          <Text style={styles.subcategory} numberOfLines={1}>{subcategoryName}</Text>
        ) : null}
        <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>
      </View>

      <View style={styles.right}>
        <Text style={[styles.amount, { color: amtColor }]}>
          {prefix}{formatAmount(Math.abs(shown.amount), withSymbol(settings, shown.currency))}
        </Text>
        {transaction.photoUri ? (
          <MaterialIcons name="photo-camera" size={12} color={colors.textTertiary} />
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

function makeStyles(scale: number, colors: ColorPalette) {
  return StyleSheet.create({
    // Inset-grouped list row: a tinted rounded-square glyph, two lines of text, amount trailing.
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md - 4,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      minHeight: 56 * scale,
      backgroundColor: colors.card,
    },
    icon: { width: 30 * scale, height: 30 * scale, borderRadius: 8 * scale, alignItems: 'center', justifyContent: 'center' },
    info: { flex: 1, gap: 1 },
    title: { ...type.body, fontSize: 16, lineHeight: 21, color: colors.text },
    subcategory: { ...type.footnote, fontSize: fontSize.sm, lineHeight: 17, color: colors.primary, fontWeight: '500' },
    subtitle: { ...type.footnote, fontSize: fontSize.sm, lineHeight: 17, color: colors.textSecondary },
    right: { alignItems: 'flex-end', gap: 2 },
    amount: { ...type.headline, fontSize: 16, lineHeight: 21, fontVariant: ['tabular-nums'] },
  });
}
