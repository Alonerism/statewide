import type { Data, Day, Repair } from '@/data/types';
import { addMonths, daysBetween, yearOf } from './dates';
import { REPAIR_TYPES, typeOf, type RepairType } from './repairTypes';

/** The day a repair counts for: when it was finished, or reported while it is still open. */
export const repairDay = (r: Repair): Day => r.doneOn ?? r.reportedOn;

export function repairsOf(data: Data, buildingId: string, unitId?: string): Repair[] {
  return data.repairs.filter((r) => r.buildingId === buildingId && (unitId === undefined || r.unitId === unitId));
}

/** Repairs that are too close together to tell apart share one dot. */
export interface Dot {
  x: number;
  repairs: Repair[];
  /** The title written beside the dot, when there is room for it. */
  label: { text: string; side: 'left' | 'right'; room: number } | null;
}
export interface Lane {
  type: RepairType;
  name: string;
  count: number;
  dots: Dot[];
}
export interface Tick {
  x: number;
  text: string;
}

/** Less than this many pixels apart, and two dots become one. */
const CLOSE = 26;
const EDGE = 14;
const GAP = 15;
const LETTER = 7.3;
const SHORTEST = 84;

/** The first day on the chart: a little before the first repair, and never less than a year ago. */
export function firstDay(repairs: Repair[], now: Day): Day {
  const first = repairs.map(repairDay).reduce((a, b) => (b < a ? b : a), now);
  const yearAgo = addMonths(now, -12);
  return first < yearAgo ? addMonths(first, -1) : yearAgo;
}

export function layLanes(repairs: Repair[], from: Day, now: Day, width: number): Lane[] {
  const span = Math.max(1, daysBetween(from, now));
  const place = (day: Day) => EDGE + (Math.min(span, daysBetween(from, day)) / span) * (width - EDGE * 2);
  return REPAIR_TYPES.flatMap(({ id, label }) => {
    const all = repairs.filter((r) => typeOf(r.title) === id);
    if (!all.length) return [];
    const shown = all.filter((r) => repairDay(r) >= from).sort((a, b) => repairDay(a).localeCompare(repairDay(b)));
    const groups: { first: number; repairs: Repair[] }[] = [];
    for (const r of shown) {
      const x = place(repairDay(r));
      const last = groups[groups.length - 1];
      if (last && x - last.first < CLOSE) last.repairs.push(r);
      else groups.push({ first: x, repairs: [r] });
    }
    let taken = 0;
    const dots = groups.map(({ first: x, repairs: list }, i): Dot => {
      const right = (groups[i + 1]?.first ?? width + GAP) - GAP - (x + GAP);
      const left = x - GAP - taken;
      const text = list[0].title;
      const need = text.length * LETTER;
      let side: 'left' | 'right' | null = null;
      if (list.length === 1) {
        if (right >= need) side = 'right';
        else if (left >= need) side = 'left';
        else if (right >= SHORTEST) side = 'right';
        else if (left >= SHORTEST) side = 'left';
      }
      taken = x + GAP + (side === 'right' ? Math.min(need, right) : 0);
      return { x, repairs: list, label: side && { text, side, room: side === 'right' ? right : left } };
    });
    return [{ type: id, name: label, count: shown.length, dots }];
  });
}

/** January firsts, or month starts when the chart covers less than a year and a half. */
export function layTicks(from: Day, now: Day, width: number): Tick[] {
  const span = Math.max(1, daysBetween(from, now));
  const at = (day: Day) => EDGE + (daysBetween(from, day) / span) * (width - EDGE * 2);
  const byMonth = span < 550;
  const days: Day[] = [];
  let day: Day = byMonth ? addMonths(`${from.slice(0, 7)}-01`, 1) : `${Number(yearOf(from)) + 1}-01-01`;
  for (; day <= now; day = addMonths(day, byMonth ? 1 : 12)) days.push(day);
  const room = byMonth ? 62 : 48;
  const step = Math.max(1, Math.ceil((days.length * room) / width));
  // Counted back from the newest, and clear of the word "Today" at the end.
  return days
    .filter((_, i) => (days.length - 1 - i) % step === 0)
    .map((d) => ({
      x: at(d),
      text: byMonth ? new Date(`${d}T12:00`).toLocaleDateString('en-US', d.slice(5, 7) === '01' ? { month: 'short', year: 'numeric' } : { month: 'short' }) : yearOf(d),
    }))
    .filter((t) => t.x < width - (byMonth ? 78 : 66) && t.x > 16);
}
