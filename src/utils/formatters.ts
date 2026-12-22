import { AppSettings } from '../types';

// Making a number format is slow on the phone, so the two in use are made once.
const WITH_CENTS = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const WHOLE = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

export function formatAmount(amount: number, settings: AppSettings, showSign = false): string {
  const sym = settings.currencySymbol ?? '₸';
  const abs = Math.abs(amount);
  const formatted = (settings.showCents ? WITH_CENTS : WHOLE).format(abs);
  const sign = showSign ? (amount < 0 ? '-' : '+') : (amount < 0 ? '-' : '');
  return settings.currencyPosition === 'before'
    ? `${sign}${sym} ${formatted}`
    : `${sign}${formatted} ${sym}`;
}

export function formatAmountShort(amount: number, currencySymbol: string): string {
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)}B ${currencySymbol}`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M ${currencySymbol}`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(0)}K ${currencySymbol}`;
  return `${Math.round(amount)} ${currencySymbol}`;
}

export function parseAmount(str: string): number {
  return parseFloat(str.replace(/[^\d.,-]/g, '').replace(',', '.')) || 0;
}

export function formatPercent(value: number, total: number): string {
  if (total === 0) return '0%';
  return `${Math.round((value / total) * 100)}%`;
}
