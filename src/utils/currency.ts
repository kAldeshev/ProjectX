// Several currencies: every account has its own currency and its operations are kept in it.
// Totals (balance, analytics) are converted to the main currency (Settings → Валюта) by the rates
// in Settings → «Курс валют», which say how many tenge one unit is worth.
import { AppSettings } from '../types';
import { useSettingsStore } from '../store/useSettingsStore';

export const CURRENCIES = [
  { code: 'KZT', symbol: '₸' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'RUB', symbol: '₽' },
  { code: 'GBP', symbol: '£' },
  { code: 'GEL', symbol: '₾' },
];

export const currencySymbol = (code?: string) => CURRENCIES.find(c => c.code === code)?.symbol ?? code ?? '';

function rate(code: string, s: AppSettings): number | null {
  if (code === 'KZT') return 1;
  const r = s.exchangeRates?.[code];
  return r && r > 0 ? r : null;
}

/** Amount in `from` → amount in `to` (unknown rate: unchanged). */
export function convert(amount: number, from: string | undefined, to: string | undefined, s = useSettingsStore.getState().settings): number {
  if (!from || !to || from === to) return amount;
  const a = rate(from, s), b = rate(to, s);
  if (!a || !b) return amount;
  return Math.round((amount * a / b) * 100) / 100;
}

/** Amount in the main currency. */
export const toMain = (amount: number, from: string | undefined, s = useSettingsStore.getState().settings) =>
  convert(amount, from ?? s.currency, s.currency, s);

/** Settings with another currency symbol, for formatAmount. */
export const withSymbol = (s: AppSettings, code?: string): AppSettings =>
  code && code !== s.currency ? { ...s, currencySymbol: currencySymbol(code) } : s;
