import React, { useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet, TextInput, LayoutAnimation } from 'react-native';
import { Text } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { MaterialIcons } from '@expo/vector-icons';
import { SettingsHeader } from '../components/SettingsList';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { FAQ } from '../data/faq';
import { getLang, tr } from '../i18n';

/** Settings → «Вопросы и ответы»: every feature explained, grouped, with search. */
export function FaqScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Russian, otherwise English (the Q&A is written in these two).
  const li = getLang() === 'ru' ? 0 : 1;
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAQ.map((s, si) => ({
      ...s,
      si,
      items: s.items.map((it, ii) => ({ ...it, key: `${si}-${ii}` }))
        .filter(it => !q || it.q[li].toLowerCase().includes(q) || it.a[li].toLowerCase().includes(q)),
    })).filter(s => s.items.length);
  }, [query, li]);

  const toggle = (key: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen(o => (o === key ? null : key));
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Вопросы и ответы')} colors={colors} />
      <View style={styles.search}>
        <MaterialIcons name="search" size={20} color={colors.textTertiary} />
        <TextInput style={styles.searchInput} value={query} onChangeText={setQuery} placeholder={tr('Поиск по вопросам')}
          placeholderTextColor={colors.textTertiary} />
        {!!query && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Очистить')} onPress={() => setQuery('')} hitSlop={8}><MaterialIcons name="close" size={18} color={colors.textTertiary} /></TouchableOpacity>
        )}
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }} keyboardShouldPersistTaps="handled">
        {sections.map(s => (
          <View key={s.si} style={{ marginTop: spacing.md }}>
            <View style={styles.sectionHead}>
              <MaterialIcons name={s.icon as any} size={16} color={colors.textSecondary} />
              <Text style={styles.sectionTitle}>{s.title[li].toUpperCase()}</Text>
            </View>
            <View style={styles.group}>
              {s.items.map((it, i) => {
                const isOpen = open === it.key || !!query.trim();
                return (
                  <TouchableOpacity key={it.key} activeOpacity={0.7} onPress={() => toggle(it.key)}
                    style={[styles.item, i < s.items.length - 1 && styles.itemBorder]} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}>
                    <View style={styles.qRow}>
                      <Text style={styles.q}>{it.q[li]}</Text>
                      <MaterialIcons name={isOpen ? 'expand-less' : 'expand-more'} size={22} color={colors.textTertiary} />
                    </View>
                    {isOpen && <Text style={styles.a}>{it.a[li]}</Text>}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ))}
        {!sections.length && <Text style={styles.empty}>{tr('Ничего не найдено')}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: colors.card },
    searchInput: { flex: 1, paddingVertical: spacing.sm + 2, color: colors.text, fontSize: fontSize.md },
    sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.lg + spacing.xs, paddingBottom: spacing.xs },
    sectionTitle: { ...T.sectionHeader, color: colors.textSecondary },
    group: { marginHorizontal: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.card, overflow: 'hidden' },
    item: { paddingHorizontal: spacing.md, paddingVertical: spacing.md },
    itemBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    qRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    q: { flex: 1, fontSize: fontSize.md, fontWeight: '600', color: colors.text },
    a: { marginTop: spacing.sm, fontSize: fontSize.sm, lineHeight: 20, color: colors.textSecondary },
    empty: { textAlign: 'center', color: colors.textTertiary, marginTop: spacing.xl },
  });
}
