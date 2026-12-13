// Interface language. Russian is the source: every text in the code is written in Russian and is
// itself the key, so t('Сохранить') shows «Сохранить» in Russian and «Save» in English. A text
// missing from the dictionary stays Russian. Parameters go in braces: t('Осталось {n}', { n }).
import { enUS, ru, zhCN, es, kk, it, de, tr as trLocale, ja } from 'date-fns/locale';
import type { Locale } from 'date-fns';
import { EN } from './en';
import { ZH } from './zh';
import { ES } from './es';
import { KK } from './kk';
import { IT } from './it';
import { DE } from './de';
import { TR } from './tr';
import { JA } from './ja';

export type Lang = 'ru' | 'en' | 'zh' | 'es' | 'kk' | 'it' | 'de' | 'tr' | 'ja';
export const LANGUAGES: { value: Lang; label: string }[] = [
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
  { value: 'kk', label: 'Қазақша' },
  { value: 'zh', label: '中文' },
  { value: 'es', label: 'Español' },
  { value: 'de', label: 'Deutsch' },
  { value: 'it', label: 'Italiano' },
  { value: 'tr', label: 'Türkçe' },
  { value: 'ja', label: '日本語' },
];
const DICTS: Partial<Record<Lang, Record<string, string>>> = { en: EN, zh: ZH, es: ES, kk: KK, it: IT, de: DE, tr: TR, ja: JA };
// weekday: the date-fns pattern of a short weekday as the language writes it — two letters in Russian,
// German and Kazakh («пн», «Mo», «дс»), one character in Japanese («月»), three elsewhere («Mon», «lun», «周一»).
const LOCALES: Record<Lang, { date: Locale; tag: string; speech: string; weekday: 'EEE' | 'EEEEEE' }> = {
  ru: { date: ru, tag: 'ru-RU', speech: 'ru-RU', weekday: 'EEEEEE' },
  en: { date: enUS, tag: 'en-US', speech: 'en-US', weekday: 'EEE' },
  zh: { date: zhCN, tag: 'zh-CN', speech: 'zh-CN', weekday: 'EEE' },
  es: { date: es, tag: 'es-ES', speech: 'es-ES', weekday: 'EEE' },
  kk: { date: kk, tag: 'kk-KZ', speech: 'kk-KZ', weekday: 'EEEEEE' },
  it: { date: it, tag: 'it-IT', speech: 'it-IT', weekday: 'EEE' },
  de: { date: de, tag: 'de-DE', speech: 'de-DE', weekday: 'EEEEEE' },
  tr: { date: trLocale, tag: 'tr-TR', speech: 'tr-TR', weekday: 'EEE' },
  ja: { date: ja, tag: 'ja-JP', speech: 'ja-JP', weekday: 'EEEEEE' },
};
export const isLang = (l: unknown): l is Lang => typeof l === 'string' && l in LOCALES;
/** Speech-recognition tag for a language. */
export const speechTag = (l: string) => (isLang(l) ? LOCALES[l].speech : 'ru-RU');

let current: Lang = 'ru';
const listeners = new Set<(l: Lang) => void>();

export function setLang(l: string | undefined) {
  const next: Lang = isLang(l) ? l : 'ru';
  if (next === current) return;
  current = next;
  listeners.forEach(fn => fn(next));
}

export const getLang = () => current;

/** Runs `fn` with texts in another language (e.g. a file made in a language the user picked), without switching the app. */
export function withLang<T>(l: string, fn: () => T): T {
  const prev = current;
  current = isLang(l) ? l : prev;
  try { return fn(); } finally { current = prev; }
}
export function onLangChange(fn: (l: Lang) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function t(text: string, vars?: Record<string, string | number | undefined | null>): string {
  // A text not yet translated into the chosen language falls back to English, then Russian.
  let s = current === 'ru' ? text : (DICTS[current]?.[text] ?? EN[text] ?? text);
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k] ?? '') : m));
  return s;
}

/** date-fns locale for the interface language. */
export const dateLocale = (): Locale => LOCALES[current].date;
/** date-fns pattern of a short weekday in the current language. */
export const weekdayPattern = () => LOCALES[current].weekday;
/** BCP 47 tag for toLocaleString and friends. */
export const localeTag = () => LOCALES[current].tag;

/** Russian plural forms; English uses the second of the three («one» / «many»). */
export function plural(n: number, one: string, few: string, many: string): string {
  if (current === 'en' || current === 'es' || current === 'it' || current === 'de') return Math.abs(n) === 1 ? t(one) : t(many);
  // Chinese, Kazakh, Turkish and Japanese nouns do not change after a number.
  if (current !== 'ru') return t(one);
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

/** The same as t(); the short name `t` is often taken by a local variable (an operation) in screens. */
export const tr = t;
