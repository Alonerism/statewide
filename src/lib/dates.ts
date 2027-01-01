import type { Day } from '@/data/types';
import { currentLanguage, t, type Language } from './language';

export function toDay(d: Date): Day {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const today = (): Day => toDay(new Date());

function parts(day: Day): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number);
  return [y, m, d];
}

export function addDays(day: Day, n: number): Day {
  const [y, m, d] = parts(day);
  return toDay(new Date(y, m - 1, d + n));
}

/** Keeps to the end of the month: Jan 31 plus one month is Feb 28. */
export function addMonths(day: Day, n: number): Day {
  const [y, m, d] = parts(day);
  const last = new Date(y, m - 1 + n + 1, 0).getDate();
  return toDay(new Date(y, m - 1 + n, Math.min(d, last)));
}

export function daysBetween(from: Day, to: Day): number {
  const [a, b, c] = parts(from);
  const [x, y, z] = parts(to);
  return Math.round((Date.UTC(x, y - 1, z) - Date.UTC(a, b - 1, c)) / 86_400_000);
}

export const yearOf = (day: Day) => day.slice(0, 4);

export function showDay(day: Day, withYear = true, language: Language = currentLanguage()): string {
  const [y, m, d] = parts(day);
  return new Date(y, m - 1, d).toLocaleDateString(language === 'es' ? 'es-US' : 'en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
  });
}

/** "March 2026", for a month written as 2026-03. */
export const monthName = (month: string) =>
  new Date(`${month}-15T12:00`).toLocaleDateString(currentLanguage() === 'es' ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' });

/** Both the word and its plural with an s need their Spanish. */
export const plural = (n: number, word: string) => `${n} ${t(n === 1 ? word : `${word}s`)}`;

export function relative(day: Day, now: Day = today()): string {
  const n = daysBetween(now, day);
  if (n === 0) return t('today');
  if (n === 1) return t('tomorrow');
  if (n === -1) return t('yesterday');
  return n > 0 ? t('in {n} days', { n }) : t('{n} days ago', { n: -n });
}

export const money = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });

/** The first day of twelve months in a row. Skip moves the start by that many months. */
export function twelveMonths(now: Day, skip = 0): Day[] {
  const start = `${now.slice(0, 7)}-01`;
  return Array.from({ length: 12 }, (_, i) => addMonths(start, skip + i));
}

export const sameMonth = (a: Day, b: Day) => a.slice(0, 7) === b.slice(0, 7);

/** The Sunday on or before this day. */
export const startOfWeek = (day: Day): Day => addDays(day, -new Date(`${day}T12:00`).getDay());
