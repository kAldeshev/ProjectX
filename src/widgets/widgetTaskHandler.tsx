import React from 'react';
import { Platform } from 'react-native';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { useSettingsStore } from '../store/useSettingsStore';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { useBudgetsStore } from '../store/useBudgetsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { loadTombstones } from '../store/syncMeta';
import { useStorageHealth } from '../store/safeStorage';
import { monthOverview } from '../utils/planning';
import { migrateBudgets } from '../utils/budgetMigration';
import { formatAmount } from '../utils/formatters';
import { AppSettings } from '../types';
import { tr, localeTag } from '../i18n';
import { DARK, FreeMoneyData, FreeMoneyWidget, LIGHT, QuickAddWidget, QuickMode, SingleActionWidget } from './widgets';

/** Widget names as declared in app.json (react-native-android-widget plugin). */
export const WIDGET_NAMES = ['QuickAdd', 'FreeMoney', 'AddPlus', 'AddVoice', 'AddLine', 'AddReceipt', 'AddStep'] as const;
const SINGLE: Record<string, QuickMode> = { AddPlus: 'add', AddVoice: 'voice', AddLine: 'line', AddReceipt: 'receipt', AddStep: 'step' };

let loaded = false;
/** With the app closed the widget runs on its own, so the data is read from storage first. */
async function ensureLoaded() {
  if (loaded) return;
  await Promise.all([
    loadTombstones(),
    useSettingsStore.getState().load(),
    useTransactionsStore.getState().load(),
    useAccountsStore.getState().load(),
    useBudgetsStore.getState().load(),
    useCategoriesStore.getState().load(),
  ]);
  // Something could not be read: nothing is migrated, and the next drawing tries again.
  if (useStorageHealth.getState().failed.length) return;
  useAccountsStore.getState().finishLoad();
  migrateBudgets();
  loaded = true;
}

/** Called by the app itself when it is running and the data is already in memory. */
export function markLoaded() {
  loaded = true;
}

function enabledModes(s: AppSettings): QuickMode[] {
  const modes: QuickMode[] = ['add'];
  if (s.voiceInputEnabled !== false) modes.push('voice');
  if (s.lineInputEnabled !== false) modes.push('line');
  if (s.receiptInputEnabled !== false) modes.push('receipt');
  if (s.stepInputEnabled !== false) modes.push('step');
  if (s.favoritesEnabled !== false) modes.push('fav');
  return modes;
}

function freeMoneyData(): FreeMoneyData {
  const settings = useSettingsStore.getState().settings;
  const o = monthOverview(settings, useBudgetsStore.getState().budgets, useTransactionsStore.getState().transactions, useAccountsStore.getState().accounts);
  const money = (n: number) => formatAmount(n, settings);
  const until = o.nextIncome
    ? tr('до {v0}', { v0: o.nextIncome.toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' }) })
    : tr('до конца месяца');
  return {
    configured: o.limit > 0 || !!o.nextIncome,
    free: money(o.freeUntilIncome),
    freeNegative: o.freeUntilIncome < 0,
    until,
    perDay: money(Math.max(0, o.perDay)),
    limitLine: o.limit > 0
      ? (o.limitLeft >= 0 ? tr('Лимит: осталось {v0}', { v0: money(o.limitLeft) }) : tr('Лимит превышен на {v0}', { v0: money(-o.limitLeft) }))
      : null,
    used: o.limit > 0 ? o.spent / o.limit : 0,
  };
}

/** The widget for a name, in light and dark versions (the launcher picks by the system theme). */
export async function renderWidgetByName(name: string, width: number, height: number) {
  await ensureLoaded();
  const settings = useSettingsStore.getState().settings;
  if (name === 'QuickAdd') {
    const modes = enabledModes(settings);
    return { light: <QuickAddWidget modes={modes} p={LIGHT} width={width} height={height} />, dark: <QuickAddWidget modes={modes} p={DARK} width={width} height={height} /> };
  }
  if (name === 'FreeMoney') {
    const d = freeMoneyData();
    return { light: <FreeMoneyWidget d={d} p={LIGHT} width={width} height={height} />, dark: <FreeMoneyWidget d={d} p={DARK} width={width} height={height} /> };
  }
  const mode = SINGLE[name] ?? 'add';
  return { light: <SingleActionWidget mode={mode} p={LIGHT} width={width} height={height} />, dark: <SingleActionWidget mode={mode} p={DARK} width={width} height={height} /> };
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo, widgetAction, renderWidget } = props;
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;
  // Also on WIDGET_RESIZED: the widget is drawn again for its new size.
  renderWidget(await renderWidgetByName(widgetInfo.widgetName, widgetInfo.width, widgetInfo.height));
}

/** After a change in the app: redraw the widgets that show data or depend on settings. */
let timer: ReturnType<typeof setTimeout> | null = null;
/** Redraws the widgets that show data and waits for it. */
export async function refreshWidgetsNow(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (timer) { clearTimeout(timer); timer = null; }
  const { requestWidgetUpdate } = require('react-native-android-widget');
  await Promise.all(['FreeMoney', 'QuickAdd'].map(widgetName =>
    requestWidgetUpdate({ widgetName, renderWidget: (info: any) => renderWidgetByName(widgetName, info.width, info.height) }).catch(() => {})));
}

export function refreshWidgets() {
  if (Platform.OS !== 'android') return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { refreshWidgetsNow(); }, 1500);
}
