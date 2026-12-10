import React, { useMemo, useState } from 'react';
import { View, Modal, TouchableOpacity, StyleSheet, FlatList, TextInput } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Text } from './AppText';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize } from '../theme';
import { tr } from '../i18n';
import { WORLD_CURRENCIES } from '../data/currencyList';
import { currencyName } from '../utils/currency';

/** Any currency of the world, with a search by code, name or symbol. */
export function CurrencyPicker({ visible, title, selected, onPick, onClose }: {
  visible: boolean; title?: string; selected?: string; onPick: (code: string) => void; onClose: () => void;
}) {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const all = WORLD_CURRENCIES.map(c => ({ ...c, name: currencyName(c.code) }));
    return s ? all.filter(c => [c.code, c.name, c.ru, c.en, c.symbol].some(x => x.toLowerCase().includes(s))) : all;
  }, [q, visible]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <View style={styles.box} onStartShouldSetResponder={() => true}>
          <Text style={styles.title}>{title ?? tr('Валюта')}</Text>
          <View style={styles.search}>
            <MaterialIcons name="search" size={18} color={colors.textTertiary} />
            <TextInput style={styles.input} value={q} onChangeText={setQ} placeholder={tr('Поиск: код, страна, название')}
              placeholderTextColor={colors.textTertiary} autoCorrect={false} />
          </View>
          <FlatList
            data={list}
            keyExtractor={c => c.code}
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: 420 }}
            renderItem={({ item }) => {
              const active = item.code === selected;
              return (
                <TouchableOpacity style={[styles.row, active && { backgroundColor: colors.cardAlt }]} onPress={() => { setQ(''); onPick(item.code); onClose(); }}>
                  <Text style={styles.sym}>{item.symbol}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{item.name}</Text>
                    <Text style={styles.code}>{item.code}</Text>
                  </View>
                  {active && <MaterialIcons name="check" size={18} color={colors.primary} />}
                </TouchableOpacity>
              );
            }}
          />
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', alignItems: 'center' },
    box: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg, width: 360, maxWidth: '92%' },
    title: { fontSize: fontSize.lg, fontWeight: '700', color: colors.text, textAlign: 'center', marginBottom: spacing.md },
    search: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: colors.cardAlt, borderRadius: radius.md, paddingHorizontal: spacing.sm, marginBottom: spacing.sm },
    input: { flex: 1, color: colors.text, fontSize: fontSize.md, paddingVertical: 8 },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10, paddingHorizontal: spacing.sm, borderRadius: radius.md },
    sym: { width: 44, fontSize: fontSize.md, fontWeight: '700', color: colors.text, textAlign: 'center' },
    name: { fontSize: fontSize.md, color: colors.text },
    code: { fontSize: fontSize.xs, color: colors.textSecondary },
  });
}
