// Several currencies: every account has its own currency and its operations are kept in it.
// Totals (balance, analytics) are converted to the main currency (Settings → Валюта) by the rates
// in Settings → «Курс валют». Rates are kept as the worth of one unit in tenge (KZT = 1 unless set),
// so any pair converts through them whatever the main currency is.
import { AppSettings } from '../types';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { WORLD_CURRENCIES, CurrencyInfo } from '../data/currencyList';
import { getLang } from '../i18n';

export const currencyInfo = (code?: string): CurrencyInfo | undefined => WORLD_CURRENCIES.find(c => c.code === code);
export const currencySymbol = (code?: string) => currencyInfo(code)?.symbol ?? code ?? '';

/** The currency's name in the interface language. */
export function currencyName(code: string): string {
  const info = currencyInfo(code);
  const lang = getLang();
  if (lang === 'ru') return info?.ru ?? code;
  if (lang !== 'en') {
    try {
      const DN = (Intl as any).DisplayNames;
      if (DN) {
        const n = new DN([lang], { type: 'currency' }).of(code);
        if (n && n !== code) return n;
      }
    } catch { /* no Intl.DisplayNames */ }
  }
  return info?.en ?? code;
}

/** The user's currencies: the main one, the ones they added, and those their accounts use. */
export function userCurrencies(s = useSettingsStore.getState().settings): string[] {
  const accs = useAccountsStore.getState().accounts.map(a => a.currency).filter(Boolean);
  return [...new Set([s.currency, ...(s.currencies ?? []), ...accs])];
}

/** Makes `code` the main currency. Accounts kept in the old main one (their operations carry
 *  no currency mark) move with it. */
export function setMainCurrency(code: string) {
  const st = useSettingsStore.getState();
  const old = st.settings.currency;
  if (old === code) return;
  const accStore = useAccountsStore.getState();
  accStore.accounts.filter(a => !a.currency || a.currency === old).forEach(a => accStore.update(a.id, { currency: code }));
  st.update({ currency: code, currencySymbol: currencySymbol(code), currencies: (st.settings.currencies ?? []).filter(c => c !== code) });
  if (!hasRate(code)) refreshRates().catch(() => {});
}

/** Adds a currency to the user's list and fetches its rate in the background (the promise settles
 *  when the fetch is over; it never rejects). */
export function addCurrency(code: string): Promise<void> {
  const st = useSettingsStore.getState();
  const list = st.settings.currencies ?? [];
  if (code !== st.settings.currency && !list.includes(code)) st.update({ currencies: [...list, code] });
  return rate(code, useSettingsStore.getState().settings) ? Promise.resolve() : refreshRates().catch(() => {});
}

/** Why `code` cannot be removed from the user's currencies: the main one, or the account kept in it.
 *  null: it can be. */
export function currencyInUse(code: string): { main: true } | { account: string } | null {
  if (code === useSettingsStore.getState().settings.currency) return { main: true };
  const acc = useAccountsStore.getState().accounts.find(a => a.currency === code);
  return acc ? { account: acc.name } : null;
}

/** Removes a currency the user added (and its rate). */
export function removeCurrency(code: string) {
  if (currencyInUse(code)) return;
  const st = useSettingsStore.getState();
  const rates = { ...(st.settings.exchangeRates ?? {}) };
  if (code !== 'KZT') delete rates[code];
  st.update({ currencies: (st.settings.currencies ?? []).filter(c => c !== code), exchangeRates: rates });
}

function rate(code: string, s: AppSettings): number | null {
  const r = s.exchangeRates?.[code];
  if (r && r > 0) return r;
  return code === 'KZT' ? 1 : null;
}
export const hasRate = (code: string, s = useSettingsStore.getState().settings) => code === s.currency || !!rate(code, s);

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

/** How many units of the main currency one unit of `code` is worth (null: no rate). */
export function rateToMain(code: string, s = useSettingsStore.getState().settings): number | null {
  const a = rate(code, s), b = rate(s.currency, s);
  return a && b ? a / b : null;
}

/** Sets the rate as «1 code = value main». */
export function setRateToMain(code: string, value: number) {
  const st = useSettingsStore.getState();
  const s = st.settings;
  const rates = { ...(s.exchangeRates ?? {}) };
  let base = rate(s.currency, s);
  if (!base) { base = 1; rates[s.currency] = 1; }
  rates[code] = value * base;
  st.update({ exchangeRates: rates });
}

/** Today's rates from a free public source (no account or key needed), for the user's currencies. */
export async function refreshRates(): Promise<void> {
  const res = await fetch('https://open.er-api.com/v6/latest/USD');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const perUsd: Record<string, number> | undefined = data?.rates;
  if (!perUsd?.KZT) throw new Error('no rates');
  const st = useSettingsStore.getState();
  const rates = { ...(st.settings.exchangeRates ?? {}) };
  for (const code of userCurrencies(st.settings)) {
    if (perUsd[code]) rates[code] = Math.round((perUsd.KZT / perUsd[code]) * 1e6) / 1e6;
  }
  rates.KZT = 1;
  st.update({ exchangeRates: rates, ratesUpdatedAt: new Date().toISOString() });
}

/** Settings with another currency symbol, for formatAmount. */
export const withSymbol = (s: AppSettings, code?: string): AppSettings =>
  code && code !== s.currency ? { ...s, currencySymbol: currencySymbol(code) } : s;
