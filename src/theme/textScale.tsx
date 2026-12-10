// Text size: one setting for the whole app plus optional ones per section (Operations, Analytics,
// Accounts, Settings). Every Text in the app is src/components/AppText, which multiplies its font size
// by the factor of the section it is shown in. The operation form keeps the normal size.
import React, { createContext, useContext } from 'react';
import { useSettingsStore } from '../store/useSettingsStore';

export type ScaleSection = 'operations' | 'analytics' | 'accounts' | 'settings';

/** The five steps, from «Очень мелкий» to «Очень крупный». */
export const SCALE_STEPS = [
  { value: 0.85, label: 'Очень мелкий' },
  { value: 0.92, label: 'Мелкий' },
  { value: 1.0, label: 'Средний' },
  { value: 1.12, label: 'Крупный' },
  { value: 1.25, label: 'Очень крупный' },
];

export const SCALE_SECTIONS: { key: ScaleSection; label: string; hint: string }[] = [
  { key: 'operations', label: 'Операции', hint: 'День, Календарь, Месяц, Итог' },
  { key: 'analytics', label: 'Аналитика', hint: 'Диаграммы и категории' },
  { key: 'accounts', label: 'Счета', hint: 'Счета, статистика, долги' },
  { key: 'settings', label: 'Настройки', hint: 'Все экраны настроек' },
];

/** The nearest of the five steps (older versions stored 0.9 / 1.1 / 1.3). */
export function stepIndex(v: number | undefined) {
  const x = v ?? 1;
  let best = 0;
  SCALE_STEPS.forEach((s, i) => { if (Math.abs(s.value - x) < Math.abs(SCALE_STEPS[best].value - x)) best = i; });
  return best;
}

const ScaleContext = createContext(1);
export const useTextScale = () => useContext(ScaleContext);

/** Which section a screen belongs to; null keeps the normal size (the operation form). */
const ROUTE_SECTION: Record<string, ScaleSection | null> = {
  Transactions: 'operations',
  Reports: 'analytics',
  Assets: 'accounts', AccountTransactions: 'accounts', Statistics: 'accounts', PersonDebts: 'accounts',
  More: 'settings', Budgets: 'settings', AddBudget: 'settings', EditBudget: 'settings', Export: 'settings',
  Categories: 'settings', Import: 'settings', AiSettings: 'settings', Sync: 'settings', InputMethods: 'settings',
  Reminders: 'settings', Security: 'settings', Backup: 'settings', Faq: 'settings', SharedAccounts: 'settings',
  AskAI: 'settings', AddAccount: 'accounts', EditAccount: 'accounts', TextScale: 'settings',
  AddTransaction: null, EditTransaction: null, StepAdd: null, Receipt: null,
};

export function useSectionFactor(section: ScaleSection | null | undefined) {
  const global = useSettingsStore(s => s.settings.uiScale);
  const own = useSettingsStore(s => (section ? s.settings.uiScaleSections?.[section] : undefined));
  if (section === null) return 1;
  return SCALE_STEPS[stepIndex(own ?? global)].value;
}

/** The whole app: the common size. */
export function AppScale({ children }: { children: React.ReactNode }) {
  const f = useSectionFactor(undefined);
  return <ScaleContext.Provider value={f}>{children}</ScaleContext.Provider>;
}

/** One screen: its section's size. */
export function RouteScale({ route, children }: { route: string; children: React.ReactNode }) {
  const section = route in ROUTE_SECTION ? ROUTE_SECTION[route] : undefined;
  const f = useSectionFactor(section);
  if (route === 'Main') return <>{children}</>;
  return <ScaleContext.Provider value={f}>{children}</ScaleContext.Provider>;
}

/** A fixed factor, for previews. */
export function FixedScale({ value, children }: { value: number; children: React.ReactNode }) {
  return <ScaleContext.Provider value={value}>{children}</ScaleContext.Provider>;
}
