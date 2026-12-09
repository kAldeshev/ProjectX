// Interface language. Russian is the source: every text in the code is written in Russian and is
// itself the key, so t('Сохранить') shows «Сохранить» in Russian and «Save» in English. A text
// missing from the dictionary stays Russian. Parameters go in braces: t('Осталось {n}', { n }).
import { enUS, ru } from 'date-fns/locale';
import type { Locale } from 'date-fns';
import { EN } from './en';

export type Lang = 'ru' | 'en';
export const LANGUAGES: { value: Lang; label: string }[] = [
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
];

let current: Lang = 'ru';
const listeners = new Set<(l: Lang) => void>();

export function setLang(l: string | undefined) {
  const next: Lang = l === 'en' ? 'en' : 'ru';
  if (next === current) return;
  current = next;
  listeners.forEach(fn => fn(next));
}

export const getLang = () => current;
export function onLangChange(fn: (l: Lang) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function t(text: string, vars?: Record<string, string | number | undefined | null>): string {
  let s = current === 'en' ? (EN[text] ?? text) : text;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k] ?? '') : m));
  return s;
}

/** date-fns locale for the interface language. */
export const dateLocale = (): Locale => (current === 'en' ? enUS : ru);
/** BCP 47 tag for toLocaleString and friends. */
export const localeTag = () => (current === 'en' ? 'en-US' : 'ru-RU');

/** Russian plural forms; English uses the second of the three («one» / «many»). */
export function plural(n: number, one: string, few: string, many: string): string {
  if (current === 'en') return Math.abs(n) === 1 ? t(one) : t(many);
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

/** The same as t(); the short name `t` is often taken by a local variable (an operation) in screens. */
export const tr = t;
