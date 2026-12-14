import React, { useMemo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet, TextInput, ActivityIndicator, Switch } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { MaterialIcons } from '@expo/vector-icons';
import { useRoute } from '@react-navigation/native';
import { SettingsHeader } from '../components/SettingsList';
import { Alert } from '../components/AppAlert';
import { SharedBadge, sharedStatusText } from '../components/SharedBadge';
import { useColors, ColorPalette } from '../theme/ThemeContext';
import { spacing, radius, fontSize, type as T } from '../theme';
import { useAccountsStore } from '../store/useAccountsStore';
import {
  useSharedStore, sharedConfigured, sharedSupported, signInShared, signOutShared, shareAccount, inviteToShared,
  cancelInvite, removeMember, acceptInvite, declineInvite, leaveShared, stopSharing, syncShared, sharedErrorText, SharedDoc,
  setSharedName, setShowAuthors, nameKey,
} from '../sync/shared';
import { tr } from '../i18n';

/** Settings → «Совместные счета»: sign in, invitations, shared accounts with their people and status. */
export function SharedAccountsScreen() {
  const colors = useColors();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const route = useRoute<any>();
  const focusId: string | undefined = route.params?.accountId;
  const { user, docs, invites, busy, error } = useSharedStore();
  const accounts = useAccountsStore(s => s.accounts);
  const [working, setWorking] = useState<string | null>(null);
  const [emails, setEmails] = useState<Record<string, string>>({});
  // The owner naming someone: which account and e-mail, and the name being typed.
  const [naming, setNaming] = useState<{ sid: string; email: string; text: string } | null>(null);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setWorking(key);
    try { await fn(); } catch (e: any) { Alert.alert(tr('Не удалось'), sharedErrorText(e) || String(e?.message ?? e)); } finally { setWorking(null); }
  };

  const local = (d: SharedDoc) => accounts.find(a => a.shared?.id === d.id);
  const unshared = accounts.filter(a => !a.shared);
  const ordered = focusId ? [...unshared].sort((a, b) => (a.id === focusId ? -1 : b.id === focusId ? 1 : 0)) : unshared;

  const share = (id: string, name: string) => Alert.alert(tr('Сделать «{name}» совместным?', { name }), tr('Счёт и все его операции будут храниться в облаке, чтобы их видели приглашённые вами люди. Остальные счета останутся только на телефоне.'), [
    { text: tr('Отмена'), style: 'cancel' },
    { text: tr('Сделать совместным'), onPress: () => run(`share-${id}`, () => shareAccount(id)) },
  ]);

  const stop = (d: SharedDoc) => Alert.alert(tr('Сделать счёт обычным?'), tr('Совместный доступ закончится, копия в облаке удалится. У вас и у участников счёт с операциями останется на телефонах как обычный.'), [
    { text: tr('Отмена'), style: 'cancel' },
    { text: tr('Сделать обычным'), style: 'destructive', onPress: () => run(`stop-${d.id}`, () => stopSharing(d.id)) },
  ]);

  const leave = (d: SharedDoc) => Alert.alert(tr('Выйти из совместного счёта?'), tr('Счёт и его операции останутся у вас на телефоне как обычный счёт, но новые изменения приходить не будут.'), [
    { text: tr('Отмена'), style: 'cancel' },
    { text: tr('Выйти из счёта'), style: 'destructive', onPress: () => run(`leave-${d.id}`, () => leaveShared(d.id)) },
  ]);

  /** A person's line: the owner's name for them (if any) over the e-mail; the owner can rename. */
  const personLine = (d: SharedDoc, email: string, suffix: string, muted: boolean, owner: boolean) => {
    const name = d.names[nameKey(email)];
    if (naming && naming.sid === d.id && naming.email === email) {
      const saveName = () => { const n = naming; setNaming(null); run(`name-${email}`, () => setSharedName(d.id, email, n.text)); };
      return (
        <View style={[styles.rowBetween, { flex: 1, gap: spacing.sm }]}>
          <TextInput style={styles.input} value={naming.text} autoFocus maxLength={40} placeholder={tr('Имя')} placeholderTextColor={colors.textTertiary}
            onChangeText={text => setNaming({ ...naming, text })} onSubmitEditing={saveName} returnKeyType="done" />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Сохранить')} hitSlop={8} onPress={saveName}>
            <MaterialIcons name="check" size={22} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Отмена')} hitSlop={8} onPress={() => setNaming(null)}>
            <MaterialIcons name="close" size={22} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <>
        <View style={{ flex: 1 }}>
          <Text style={[styles.text, muted && { color: colors.textTertiary }]} numberOfLines={1}>{(name || email) + suffix}</Text>
          {name ? <Text style={styles.label} numberOfLines={1}>{email}</Text> : null}
        </View>
        {owner && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Задать имя')} hitSlop={8} onPress={() => setNaming({ sid: d.id, email, text: name ?? '' })}>
            <MaterialIcons name="edit" size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        )}
      </>
    );
  };

  const body = () => {
    if (!sharedSupported) return <Text style={styles.note}>{tr('Совместные счета работают в приложении на телефоне. На компьютер они приходят через синхронизацию с телефоном.')}</Text>;
    if (!sharedConfigured) return <Text style={styles.note}>{tr('Совместные счета ещё не настроены для этой версии приложения.')}</Text>;
    if (!user) {
      return (
        <View style={styles.card}>
          <Text style={styles.text}>{tr('Совместный счёт видят и ведут несколько человек: например, семейный бюджет. Операции по нему появляются у всех участников.')}</Text>
          <Text style={[styles.text, { marginTop: spacing.sm }]}>{tr('В облако попадают только совместные счета и их операции. Все остальные данные остаются на телефоне.')}</Text>
          <TouchableOpacity style={styles.primary} onPress={() => run('signin', signInShared)} disabled={!!working}>
            {working === 'signin' ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>{tr('Войти через Google')}</Text>}
          </TouchableOpacity>
        </View>
      );
    }
    return (
      <>
        <View style={[styles.card, styles.rowBetween]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{tr('Вы вошли как')}</Text>
            <Text style={styles.text}>{user.email}</Text>
          </View>
          <TouchableOpacity onPress={() => syncShared()} hitSlop={8} style={{ marginRight: spacing.md }} accessibilityLabel={tr('Синхронизировать сейчас')}>
            {busy ? <ActivityIndicator color={colors.primary} /> : <MaterialIcons name="sync" size={22} color={colors.primary} />}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => signOutShared()} hitSlop={8}><Text style={styles.link}>{tr('Выйти')}</Text></TouchableOpacity>
        </View>
        {!!error && <Text style={[styles.note, { color: colors.expense }]}>{error}</Text>}

        {invites.length > 0 && <Text style={styles.section}>{tr('ПРИГЛАШЕНИЯ')}</Text>}
        {invites.map(d => (
          <View key={d.id} style={styles.card}>
            <Text style={styles.text}>{tr('{email} приглашает вас в счёт «{name}»', { email: d.ownerEmail, name: d.name })}</Text>
            <View style={[styles.rowBetween, { marginTop: spacing.md, gap: spacing.sm }]}>
              <TouchableOpacity style={[styles.secondary, { flex: 1 }]} onPress={() => run(`decline-${d.id}`, () => declineInvite(d.id))}>
                <Text style={styles.secondaryText}>{tr('Отклонить')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primary, { flex: 1, marginTop: 0 }]} onPress={() => run(`accept-${d.id}`, () => acceptInvite(d.id))}>
                {working === `accept-${d.id}` ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>{tr('Принять')}</Text>}
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {docs.length > 0 && <Text style={styles.section}>{tr('СОВМЕСТНЫЕ СЧЕТА')}</Text>}
        {docs.map(d => {
          const acc = local(d);
          const owner = d.ownerUid === user.uid;
          return (
            <View key={d.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.title} numberOfLines={1}>{acc?.name ?? d.name}</Text>
                {acc && <SharedBadge account={acc} />}
              </View>
              <Text style={styles.label}>{sharedStatusText()}</Text>

              <Text style={[styles.label, { marginTop: spacing.md }]}>{tr('УЧАСТНИКИ')}</Text>
              {d.members.map(uid => (
                <View key={uid} style={styles.person}>
                  <MaterialIcons name={uid === d.ownerUid ? 'star' : 'person'} size={18} color={colors.textSecondary} />
                  {personLine(d, d.people[uid]?.email ?? uid, `${uid === user.uid ? ` (${tr('вы')})` : ''}${uid === d.ownerUid ? ` · ${tr('владелец')}` : ''}`, false, owner)}
                  {owner && uid !== user.uid && (
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Удалить')} hitSlop={8} onPress={() => Alert.alert(tr('Убрать участника?'), d.people[uid]?.email ?? '', [
                      { text: tr('Отмена'), style: 'cancel' },
                      { text: tr('Убрать'), style: 'destructive', onPress: () => run(`rm-${uid}`, () => removeMember(d.id, uid)) },
                    ])}>
                      <MaterialIcons name="remove-circle-outline" size={20} color={colors.expense} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
              {d.invites.map(e => (
                <View key={e} style={styles.person}>
                  <MaterialIcons name="schedule" size={18} color={colors.textTertiary} />
                  {personLine(d, e, ` · ${tr('приглашён')}`, true, owner)}
                  {owner && (
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Отменить')} hitSlop={8} onPress={() => run(`ci-${e}`, () => cancelInvite(d.id, e))}>
                      <MaterialIcons name="close" size={20} color={colors.textTertiary} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}

              {owner && (
                <View style={[styles.rowBetween, { marginTop: spacing.sm, gap: spacing.sm }]}>
                  <TextInput style={styles.input} value={emails[d.id] ?? ''} onChangeText={v => setEmails(s => ({ ...s, [d.id]: v }))}
                    placeholder={tr('Почта Google участника')} placeholderTextColor={colors.textTertiary} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
                  <TouchableOpacity style={[styles.primary, { marginTop: 0, paddingHorizontal: spacing.md }]} disabled={!(emails[d.id] ?? '').trim() || !!working}
                    onPress={() => run(`inv-${d.id}`, async () => { await inviteToShared(d.id, emails[d.id] ?? ''); setEmails(s => ({ ...s, [d.id]: '' })); })}>
                    {working === `inv-${d.id}` ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>{tr('Пригласить')}</Text>}
                  </TouchableOpacity>
                </View>
              )}
              {owner && <Text style={styles.hint}>{tr('Участник откроет «Настройки → Совместные счета», войдёт через эту почту Google и примет приглашение.')}</Text>}
              {owner && <Text style={styles.hint}>{tr('Карандаш рядом с участником задаёт ему имя — его увидят все участники в операциях и статистике.')}</Text>}

              <View style={[styles.rowBetween, { marginTop: spacing.md, gap: spacing.sm }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.text}>{tr('Показывать, кто добавил операцию')}</Text>
                  <Text style={styles.label}>{owner ? tr('В операции и в «Счета → Статистика». Меняет только владелец.') : tr('Включает и выключает владелец счёта.')}</Text>
                </View>
                <Switch value={d.showAuthors} disabled={!owner || !!working} onValueChange={v => run(`authors-${d.id}`, () => setShowAuthors(d.id, v))}
                  trackColor={{ false: colors.fill, true: colors.success }} thumbColor="#FFFFFF" />
              </View>

              <TouchableOpacity style={{ marginTop: spacing.md }} onPress={() => (owner ? stop(d) : leave(d))}>
                <Text style={[styles.link, { color: colors.expense }]}>{owner ? tr('Сделать обычным счётом') : tr('Выйти из совместного счёта')}</Text>
              </TouchableOpacity>
            </View>
          );
        })}

        <Text style={styles.section}>{tr('СДЕЛАТЬ СЧЁТ СОВМЕСТНЫМ')}</Text>
        <View style={[styles.card, { paddingVertical: spacing.xs }]}>
          {ordered.length === 0 && <Text style={[styles.text, { paddingVertical: spacing.sm }]}>{tr('Все счета уже совместные.')}</Text>}
          {ordered.map((a, i) => (
            <TouchableOpacity key={a.id} style={[styles.accRow, i < ordered.length - 1 && styles.border]} onPress={() => share(a.id, a.name)} disabled={!!working}>
              <MaterialIcons name={a.icon as any} size={20} color={a.color} />
              <Text style={[styles.text, { flex: 1 }, a.id === focusId && { fontWeight: '700' }]} numberOfLines={1}>{a.name}</Text>
              {working === `share-${a.id}` ? <ActivityIndicator color={colors.primary} /> : <MaterialIcons name="group-add" size={20} color={colors.primary} />}
            </TouchableOpacity>
          ))}
        </View>
      </>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Совместные счета')} colors={colors} />
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }} keyboardShouldPersistTaps="handled">
        {body()}
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ColorPalette) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { flex: 1, ...T.headline, color: colors.text },
    text: { fontSize: fontSize.md, color: colors.text },
    label: { fontSize: fontSize.xs, color: colors.textSecondary, marginTop: 2 },
    note: { fontSize: fontSize.sm, color: colors.textSecondary, marginBottom: spacing.md },
    hint: { fontSize: fontSize.xs, color: colors.textTertiary, marginTop: spacing.sm },
    section: { ...T.sectionHeader, color: colors.textSecondary, marginTop: spacing.sm, marginBottom: spacing.sm, marginLeft: spacing.xs },
    primary: { marginTop: spacing.md, backgroundColor: colors.primary, borderRadius: radius.round, paddingVertical: spacing.sm + 2, alignItems: 'center', justifyContent: 'center', minHeight: 42 },
    primaryText: { color: colors.white, fontSize: fontSize.md, fontWeight: '700' },
    secondary: { borderRadius: radius.round, paddingVertical: spacing.sm + 2, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, minHeight: 42, justifyContent: 'center' },
    secondaryText: { color: colors.textSecondary, fontSize: fontSize.md },
    link: { color: colors.primary, fontSize: fontSize.md, fontWeight: '600' },
    person: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
    input: { flex: 1, backgroundColor: colors.surface, color: colors.text, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: fontSize.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    accRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
    border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  });
}
