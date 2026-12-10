import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { Account } from '../types';
import { colors, fontSize, spacing, radius, shadow } from '../theme';
import { formatAmount } from '../utils/formatters';
import { withSymbol } from '../utils/currency';
import { useSettingsStore } from '../store/useSettingsStore';

interface Props {
  account: Account;
  onPress?: () => void;
  selected?: boolean;
}

export function AccountCard({ account, onPress, selected }: Props) {
  const settings = useSettingsStore(s => s.settings);

  return (
    <TouchableOpacity
      style={[
        styles.card,
        { borderColor: selected ? account.color : 'transparent' },
        selected && { backgroundColor: `${account.color}18` },
      ]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <View style={[styles.iconWrap, { backgroundColor: `${account.color}22` }]}>
        <MaterialIcons name={account.icon as any} size={22} color={account.color} />
      </View>
      <Text style={styles.name} numberOfLines={1}>{account.name}</Text>
      <Text style={[styles.balance, { color: account.balance < 0 ? colors.expense : colors.text }]}>
        {formatAmount(account.balance, withSymbol(settings, account.currency))}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 140,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginRight: spacing.sm,
    borderWidth: 2,
    ...shadow.sm,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  name: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  balance: {
    fontSize: fontSize.lg,
    fontWeight: '700',
    color: colors.text,
  },
});
