import React, { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { padBottom } from '../utils/insets';
import { View, Modal, TouchableOpacity, StyleSheet, FlatList } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Text } from './AppText';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize } from '../theme';
import { localeTag, tr } from '../i18n';
import { Transaction } from '../types';
import { useSettingsStore } from '../store/useSettingsStore';
import { formatAmount } from '../utils/formatters';
import { withSymbol } from '../utils/currency';
import { getCategoryById } from '../data/categories';

/** The operations behind a tapped part of a chart; an operation opens for editing. */
export function TxListSheet({ data, onClose }: {
  data: { title: string; color: string; txs: Transaction[] } | null; onClose: () => void;
}) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const settings = useSettingsStore(s => s.settings);
  const navigation = useNavigation<any>();
  const txs = useMemo(() => [...(data?.txs ?? [])].sort((a, b) => b.date.localeCompare(a.date)), [data]);
  return (
    <Modal visible={!!data} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <View style={[styles.sheet, padBottom(styles.sheet, insets.bottom)]} onStartShouldSetResponder={() => true}>
          <View style={styles.header}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: data?.color }} />
            <Text style={styles.title} numberOfLines={1}>{data?.title}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Закрыть')} hitSlop={8} onPress={onClose}><MaterialIcons name="close" size={20} color={colors.textSecondary} /></TouchableOpacity>
          </View>
          <FlatList
            data={txs}
            keyExtractor={t => t.id}
            ListEmptyComponent={<Text style={styles.empty}>—</Text>}
            ItemSeparatorComponent={() => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.row} onPress={() => { onClose(); navigation.navigate('EditTransaction', { transactionId: item.id }); }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.note} numberOfLines={1}>{item.note || getCategoryById(item.categoryId)?.name || '—'}</Text>
                  <Text style={styles.date}>{new Date(item.date).toLocaleDateString(localeTag(), { day: '2-digit', month: 'short', year: 'numeric' })}</Text>
                </View>
                <Text style={[styles.amt, { color: item.type === 'income' || item.isRefund ? colors.income : item.type === 'expense' ? colors.expense : colors.transfer }]}>
                  {formatAmount(item.amount, withSymbol(settings, item.currency))}
                </Text>
              </TouchableOpacity>
            )}
            contentContainerStyle={{ paddingBottom: 24 }}
          />
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '75%', paddingHorizontal: spacing.lg },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
    title: { flex: 1, fontSize: fontSize.lg, fontWeight: '700', color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: spacing.sm },
    note: { fontSize: fontSize.md, color: colors.text },
    date: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
    amt: { fontSize: fontSize.md, fontWeight: '600' },
    empty: { textAlign: 'center', color: colors.textTertiary, padding: spacing.lg },
  });
}
