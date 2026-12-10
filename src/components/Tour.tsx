// Interactive tutorial: walks through every tab, dims the screen and highlights the button or
// block being explained, with a pointing hand on the things to press.
import React, { useEffect, useRef, useState } from 'react';
import { View, TouchableOpacity, StyleSheet, Animated, Easing, useWindowDimensions, Platform } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { createNavigationContainerRef } from '@react-navigation/native';
import { create } from 'zustand';
import { useColors } from '../theme/ThemeContext';
import { tr } from '../i18n';
import { fontSize, spacing, radius } from '../theme';

export const navigationRef = createNavigationContainerRef<any>();

type Tab = 'Transactions' | 'Reports' | 'Assets' | 'More';

interface Step {
  tab: Tab;
  /** Element to highlight (registered with useTourTarget); none: the card is shown in the middle. */
  target?: string;
  title: string;
  text: string;
  /** Show a pointing hand: this is something to press. */
  tap?: boolean;
}

const TAB_INFO: Record<Tab, { label: string; icon: string }> = {
  Transactions: { label: 'Операции', icon: 'receipt-long' },
  Reports: { label: 'Аналитика', icon: 'bar-chart' },
  Assets: { label: 'Счета', icon: 'account-balance-wallet' },
  More: { label: 'Настройки', icon: 'settings' },
};

const STEPS: Step[] = [
  { tab: 'Transactions', title: 'Вкладка «Операции»', text: 'Здесь все ваши доходы, расходы и переводы. Пройдём по главным кнопкам — нажимайте «Далее».' },
  { tab: 'Transactions', target: 'tx-month', title: 'Выбор месяца', text: 'Стрелками ‹ › листайте месяцы. Все суммы на экране — за выбранный месяц.', tap: true },
  { tab: 'Transactions', target: 'tx-tools', title: 'Избранное, поиск и фильтр', text: '★ — избранные операции для повторного ввода, лупа — поиск по всем операциям, ползунки — показать только доходы или расходы.', tap: true },
  { tab: 'Transactions', target: 'tx-subtabs', title: 'Режимы просмотра', text: 'День — список по дням. Календарь — суммы на каждый день. Месяц — по неделям. Итог — бюджет и выгрузка в Excel. Заметка — операции с заметками.', tap: true },
  { tab: 'Transactions', target: 'tx-summary', title: 'Итоги месяца', text: 'Доход, расход и баланс за выбранный месяц.' },
  { tab: 'Transactions', target: 'fab-add', title: 'Новая операция', text: 'Нажмите «+», чтобы добавить операцию в обычной форме. Сумму удобно считать встроенным калькулятором.', tap: true },
  { tab: 'Transactions', target: 'fab-mic', title: 'Голосовой ввод', text: 'Нажмите и скажите, например: «Кофе 1500 с карты». Если категория или счёт неясны — приложение переспросит, ответить можно голосом. Кнопку можно отключить в настройках.', tap: true },
  { tab: 'Transactions', target: 'fab-step', title: 'Пошаговый ввод', text: 'Операция в несколько касаний: тип → дата → категория → счёт → сумма → заметка. Частые категории, суммы и заметки — сразу на экране. Кнопку можно отключить в настройках.', tap: true },
  { tab: 'Reports', title: 'Вкладка «Аналитика»', text: 'Анализ расходов и доходов по категориям.' },
  { tab: 'Reports', target: 'rep-period', title: 'Период', text: 'Стрелками листайте период, а справа выберите: неделя, месяц, год или свой период.', tap: true },
  { tab: 'Reports', target: 'rep-mode', title: 'Расходы или доходы', text: 'Переключайте, что показывает диаграмма.', tap: true },
  { tab: 'Reports', target: 'rep-chart', title: 'Структура по категориям', text: 'Доля каждой категории. Ниже — список: нажмите на категорию, чтобы увидеть все её операции. Ещё ниже — динамика за полгода.' },
  { tab: 'Assets', title: 'Вкладка «Счета»', text: 'Ваши счета: наличные, карты, вклады и долги.' },
  { tab: 'Assets', target: 'assets-totals', title: 'Общий баланс', text: 'Сколько у вас всего, сколько долгов и чистый баланс.' },
  { tab: 'Assets', target: 'assets-first', title: 'Счёт', text: 'Нажмите на счёт — откроются операции только по нему, как во вкладке «Операции». Значок ✏️ там открывает настройки счёта. Долгое нажатие — меню счёта.', tap: true },
  { tab: 'Assets', target: 'assets-add', title: 'Новый счёт', text: 'Добавьте карту, наличные, вклад или кредит.', tap: true },
  { tab: 'More', title: 'Вкладка «Настройки»', text: 'Всё, что настраивает приложение под вас.' },
  { tab: 'More', target: 'more-budgets', title: 'Бюджеты', text: 'Лимиты по категориям на неделю, месяц или год. Прогресс виден во вкладке «Операции» → «Итог».', tap: true },
  { tab: 'More', target: 'more-categories', title: 'Категории', text: 'Добавляйте, переименовывайте и удаляйте категории и подкатегории — в том числе стандартные.', tap: true },
  { tab: 'More', target: 'more-ai', title: 'ИИ', text: 'Ключ ИИ улучшает голосовой ввод: точнее понимает категории и поправляет заметки.', tap: true },
  { tab: 'More', target: 'more-data', title: 'Экспорт и импорт', text: 'Резервная копия, выгрузка операций в Excel с дашбордом и загрузка бюджета из Excel-шаблона.', tap: true },
  { tab: 'More', target: 'more-sync', title: 'Связь с ПК', text: 'Синхронизация с программой на компьютере по Wi-Fi.', tap: true },
  { tab: 'More', target: 'more-settings', title: 'Параметры', text: 'Валюта, курсы, начало недели, масштаб текста, кнопки голосового и пошагового ввода.' },
  { tab: 'More', title: 'Готово!', text: 'Обучение можно пройти снова: Настройки → «Обучение». Удачного учёта!' },
];

// ── Targets ──────────────────────────────────────────────────────────────

type Rect = { x: number; y: number; w: number; h: number };
const targets = new Map<string, Set<React.RefObject<any>>>();

/** Attach the returned ref to a View or Touchable to let the tour highlight it. */
export function useTourTarget(id: string, enabled = true) {
  const ref = useRef<any>(null);
  useEffect(() => {
    if (!enabled) return;
    let set = targets.get(id);
    if (!set) targets.set(id, (set = new Set()));
    set.add(ref);
    return () => { set!.delete(ref); };
  }, [id, enabled]);
  return ref;
}

function measureRef(ref: React.RefObject<any>): Promise<Rect | null> {
  return new Promise(resolve => {
    const node = ref.current;
    if (!node?.measureInWindow) return resolve(null);
    const timer = setTimeout(() => resolve(null), 300);
    node.measureInWindow((x: number, y: number, w: number, h: number) => {
      clearTimeout(timer);
      resolve(w > 0 && h > 0 ? { x, y, w, h } : null);
    });
  });
}

/** The visible element registered under this id (hidden tabs measure as empty). */
async function measureTarget(id: string, win: { width: number; height: number }): Promise<Rect | null> {
  for (const ref of targets.get(id) ?? []) {
    const r = await measureRef(ref);
    if (r && r.x < win.width && r.x + r.w > 0 && r.y < win.height && r.y + r.h > 0) return r;
  }
  return null;
}

// ── State ────────────────────────────────────────────────────────────────

const useTour = create<{ active: boolean; step: number }>(() => ({ active: false, step: 0 }));

export function startTour() {
  useTour.setState({ active: true, step: 0 });
}

// ── Overlay ──────────────────────────────────────────────────────────────

const DIM = 'rgba(0,0,0,0.72)';
const PAD = 6;

export function TourOverlay() {
  const { active, step } = useTour();
  const colors = useColors();
  const win = useWindowDimensions();
  const [rect, setRect] = useState<Rect | null>(null);
  const [ready, setReady] = useState(false);
  const dirRef = useRef(1);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [active]);

  // Open the step's tab, then find the element to highlight.
  useEffect(() => {
    if (!active) return;
    const s = STEPS[step];
    let cancelled = false;
    setReady(false);
    (async () => {
      for (let i = 0; i < 40 && !navigationRef.isReady(); i++) await wait(100);
      const current = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
      if (current !== s.tab) {
        navigationRef.navigate('Main', { screen: s.tab });
        await wait(450);
      }
      let found: Rect | null = null;
      if (s.target) {
        for (let i = 0; i < 6 && !found && !cancelled; i++) {
          found = await measureTarget(s.target, win);
          if (!found) await wait(200);
        }
        // Nothing to show (turned off, no data yet): go on to the next step.
        if (!found && !cancelled) {
          const next = step + dirRef.current;
          if (next >= 0 && next < STEPS.length) useTour.setState({ step: next });
          else useTour.setState({ active: false });
          return;
        }
      }
      if (!cancelled) { setRect(found); setReady(true); }
    })();
    return () => { cancelled = true; };
  }, [active, step, win.width, win.height]);

  if (!active) return null;
  const s = STEPS[step];
  const go = (d: number) => {
    dirRef.current = d;
    const next = step + d;
    if (next >= STEPS.length) useTour.setState({ active: false });
    else if (next >= 0) useTour.setState({ step: next });
  };
  const close = () => useTour.setState({ active: false });

  const hole = rect && ready
    ? { x: rect.x - PAD, y: rect.y - PAD, w: rect.w + PAD * 2, h: rect.h + PAD * 2 }
    : null;
  const cardW = Math.min(win.width - 32, 380);
  const cardLeft = hole
    ? Math.max(16, Math.min(hole.x + hole.w / 2 - cardW / 2, win.width - cardW - 16))
    : (win.width - cardW) / 2;
  const below = hole ? hole.y + hole.h / 2 < win.height / 2 : false;
  const cardPos = hole
    ? (below ? { top: Math.min(hole.y + hole.h + 18, win.height - 220) } : { bottom: Math.min(win.height - hole.y + 18, win.height - 220) })
    : { top: win.height / 2 - 110 };
  const isLast = step === STEPS.length - 1;
  const info = TAB_INFO[s.tab];
  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
  const handShift = pulse.interpolate({ inputRange: [0, 1], outputRange: [0, 8] });

  return (
    <View style={StyleSheet.absoluteFill}>
      {hole ? (
        <>
          <View style={[st.dim, { left: 0, top: 0, right: 0, height: Math.max(hole.y, 0) }]} />
          <View style={[st.dim, { left: 0, top: hole.y + hole.h, right: 0, bottom: 0 }]} />
          <View style={[st.dim, { left: 0, top: hole.y, width: Math.max(hole.x, 0), height: hole.h }]} />
          <View style={[st.dim, { left: hole.x + hole.w, top: hole.y, right: 0, height: hole.h }]} />
          {/* Blocks presses on the highlighted element itself. */}
          <View style={{ position: 'absolute', left: hole.x, top: hole.y, width: hole.w, height: hole.h }} />
          <Animated.View
            pointerEvents="none"
            style={[st.ring, {
              left: hole.x, top: hole.y, width: hole.w, height: hole.h,
              borderColor: colors.primary, transform: [{ scale: ringScale }],
            }]}
          />
          {s.tap && (
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: Math.min(hole.x + hole.w / 2 - 6, win.width - 52),
                top: Math.min(hole.y + hole.h / 2 - 4, win.height - 52),
                transform: [{ translateY: handShift }],
              }}
            >
              <MaterialIcons name="touch-app" size={46} color="#fff" style={st.handShadow} />
            </Animated.View>
          )}
        </>
      ) : (
        <View style={[st.dim, StyleSheet.absoluteFill]} />
      )}

      {(ready || !s.target) && (
        <View style={[st.card, { width: cardW, left: cardLeft, backgroundColor: colors.card, borderColor: colors.border }, cardPos]}>
          <View style={st.cardTop}>
            <View style={[st.chip, { backgroundColor: colors.primaryBg }]}>
              <MaterialIcons name={info.icon as any} size={14} color={colors.primary} />
              <Text style={[st.chipText, { color: colors.primary }]}>{tr(info.label)}</Text>
            </View>
            <Text style={[st.counter, { color: colors.textTertiary }]}>{step + 1} / {STEPS.length}</Text>
            <TouchableOpacity onPress={close} hitSlop={10} accessibilityLabel={tr('Закрыть обучение')}>
              <MaterialIcons name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <Text style={[st.title, { color: colors.text }]}>{tr(s.title)}</Text>
          <Text style={[st.text, { color: colors.textSecondary }]}>{tr(s.text)}</Text>
          <View style={st.progress}>
            <View style={[st.progressFill, { width: `${((step + 1) / STEPS.length) * 100}%`, backgroundColor: colors.primary }]} />
          </View>
          <View style={st.buttons}>
            <TouchableOpacity
              style={[st.btn, st.btnBack, { borderColor: colors.border, opacity: step === 0 ? 0.35 : 1 }]}
              onPress={() => go(-1)} disabled={step === 0}
            >
              <MaterialIcons name="arrow-back" size={18} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity style={[st.btn, st.btnNext, { backgroundColor: colors.primary }]} onPress={() => go(1)}>
              <Text style={st.btnNextText}>{isLast ? tr('Начать работу') : tr('Далее')}</Text>
              {!isLast && <MaterialIcons name="arrow-forward" size={18} color="#fff" />}
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

const st = StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: DIM },
  ring: { position: 'absolute', borderWidth: 2.5, borderRadius: radius.md },
  handShadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  card: {
    position: 'absolute', borderRadius: radius.xl, padding: spacing.lg, gap: spacing.sm, borderWidth: 1,
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 12,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.round },
  chipText: { fontSize: fontSize.xs, fontWeight: '700' },
  counter: { flex: 1, fontSize: fontSize.xs, textAlign: 'right' },
  title: { fontSize: fontSize.lg, fontWeight: '800' },
  text: { fontSize: fontSize.md, lineHeight: 21 },
  progress: { height: 3, borderRadius: 2, backgroundColor: 'rgba(128,128,128,0.25)', overflow: 'hidden', marginTop: spacing.xs },
  progressFill: { height: 3 },
  buttons: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  btn: { borderRadius: radius.round, paddingVertical: spacing.sm + 2, alignItems: 'center', justifyContent: 'center' },
  btnBack: { width: 48, borderWidth: 1 },
  btnNext: { flex: 1, flexDirection: 'row', gap: spacing.xs },
  btnNextText: { color: '#fff', fontWeight: '700', fontSize: fontSize.md },
});
