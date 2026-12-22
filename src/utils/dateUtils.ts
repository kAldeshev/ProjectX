import {
  format,
  parseISO as _parseISO,
  isToday,
  isYesterday,
  isSameDay as _isSameDay,
  isSameMonth as _isSameMonth,
  isSameYear,
  addMonths as _addMonths,
  subMonths as _subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  startOfYear,
  endOfYear,
  eachDayOfInterval,
  isSameWeek,
} from 'date-fns';
import { tr, dateLocale, getLang, localeTag, weekdayPattern } from '../i18n';
import { ru } from 'date-fns/locale';

export { startOfMonth, endOfMonth, startOfWeek, endOfWeek, startOfYear, endOfYear };

export const parseISO = _parseISO;
export const isSameDay = _isSameDay;
export const isSameMonth = _isSameMonth;
export const addMonths = _addMonths;
export const subMonths = _subMonths;

/**
 * The day an operation belongs to on this phone's calendar, as yyyy-MM-dd. Dates are stored in UTC
 * (…Z), so cutting the first ten characters put late-evening and night operations on the wrong day.
 */
export function localDayKey(value: string | Date): string {
  const d = typeof value === 'string' ? _parseISO(value) : value;
  return isNaN(d.getTime()) ? String(value).slice(0, 10) : format(d, 'yyyy-MM-dd');
}

export function formatDate(dateStr: string): string {
  const d = _parseISO(dateStr);
  if (isToday(d)) return tr('Сегодня');
  if (isYesterday(d)) return tr('Вчера');
  return format(d, 'd MMMM yyyy', { locale: dateLocale() });
}

export function formatMonthYear(date: Date): string {
  return format(date, 'LLLL yyyy', { locale: dateLocale() });
}

/** «Дек 2026». */
export function formatMonthYearShort(date: Date): string {
  const m = format(date, 'LLL', { locale: dateLocale() }).replace('.', '');
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${date.getFullYear()}`;
}

export function formatMonthShort(date: Date): string {
  return format(date, 'LLL', { locale: dateLocale() });
}

/** The short month name as the system writes it («дек.»), for chart axes; worked out once per language. */
const monthLabelCache = new Map<string, string>();
export function monthLabel(d: Date): string {
  const key = `${localeTag()}:${d.getMonth()}`;
  let label = monthLabelCache.get(key);
  if (label === undefined) {
    label = d.toLocaleString(localeTag(), { month: 'short' });
    monthLabelCache.set(key, label);
  }
  return label;
}

export function formatDateShort(dateStr: string): string {
  const d = _parseISO(dateStr);
  return format(d, 'dd.MM.yyyy');
}

export function formatDayNum(d: Date): string {
  return format(d, 'd');
}

export function formatWeekday(d: Date): string {
  return format(d, weekdayPattern(), { locale: dateLocale() });
}

/** The short weekday names from Monday to Sunday, capitalised; worked out once per language. */
const weekdayCache = new Map<string, string[]>();
export function weekdayNames(): string[] {
  const lang = getLang();
  let names = weekdayCache.get(lang);
  if (!names) {
    names = Array.from({ length: 7 }, (_, i) => {
      const s = formatWeekday(new Date(2024, 0, 1 + i));   // 1 January 2024 was a Monday
      return s.charAt(0).toUpperCase() + s.slice(1);
    });
    weekdayCache.set(lang, names);
  }
  return names;
}

export function formatFullWeekday(d: Date): string {
  return format(d, 'EEEE', { locale: dateLocale() });
}

export interface DateGroup<T> {
  label: string;
  date: string;
  items: T[];
}

export function groupByDate<T extends { date: string }>(items: T[]): DateGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = localDayKey(item.date);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(item);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, dayItems]) => ({
      label: formatDate(key),
      date: key,
      items: dayItems,
    }));
}

export function getLast6Months(): Date[] {
  const result: Date[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    result.push(_subMonths(now, i));
  }
  return result;
}

export function getMonthRange(date: Date): { start: Date; end: Date } {
  return { start: startOfMonth(date), end: endOfMonth(date) };
}

export function getWeekRange(date: Date): { start: Date; end: Date } {
  return {
    start: startOfWeek(date, { weekStartsOn: 1 }),
    end: endOfWeek(date, { weekStartsOn: 1 }),
  };
}

export function getYearRange(date: Date): { start: Date; end: Date } {
  return { start: startOfYear(date), end: endOfYear(date) };
}

export function getCalendarDays(month: Date): Date[] {
  const start = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
  const end = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
  return eachDayOfInterval({ start, end });
}
