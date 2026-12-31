import type { Data, Day, Repair } from '@/data/types';
import { addMonths, daysBetween, money, today } from './dates';
import { byLabel, costOf } from './logic';
import { locale, say, t } from './language';
import { REPAIR_TYPES, typeOf, type RepairType } from './repairTypes';
import { repairDay } from './timeline';

export type Measure = 'cost' | 'count' | 'days';

export interface Row {
  id: string;
  name: string;
  href: string;
  value: number | null;
  repairs: number;
}
export interface TypeRow {
  type: RepairType;
  name: string;
  mine: number | null;
  other: number | null;
}
export interface Comparison {
  /** Everyone being compared, highest first. */
  rows: Row[];
  mine: number | null;
  /** The average of the others, or the one picked to compare with. */
  other: number | null;
  /** The average of all the others, whoever was picked. */
  average: number | null;
  types: TypeRow[];
  /** How many repairs each side rests on. */
  mineRepairs: number;
  otherRepairs: number;
  /** Finished repairs with no cost written down, on either side. */
  noCost: number;
}

/** A building or an apartment, or several of them together. Size is the number of apartments. */
interface Group {
  repairs: Repair[];
  size: number;
}

/** Repairs entered after the fact carry one date for both, which says nothing about how long the work took. */
const timed = (r: Repair) => r.doneOn !== null && r.reportedOn < r.doneOn;
const counts = (measure: Measure) => (measure === 'days' ? timed : measure === 'cost' ? (r: Repair) => costOf(r) !== null : () => true);

function measureOf({ repairs, size }: Group, measure: Measure, per: number): number | null {
  if (measure === 'days') {
    const list = repairs.filter(timed);
    return list.length ? list.reduce((sum, r) => sum + daysBetween(r.reportedOn, r.doneOn!), 0) / list.length : null;
  }
  if (!size) return null;
  return measure === 'count' ? (repairs.length / size) * per : repairs.reduce((sum, r) => sum + (costOf(r) ?? 0), 0) / size;
}

const join = (groups: Group[]): Group => ({ repairs: groups.flatMap((g) => g.repairs), size: groups.reduce((sum, g) => sum + g.size, 0) });

type Member = Group & { id: string; name: string; href: string };

function compare(members: Member[], id: string, against: string, measure: Measure, per: number): Comparison {
  const me = members.find((m) => m.id === id)!;
  const others = join(members.filter((m) => m.id !== id));
  const other: Group = members.find((m) => m.id === against && m.id !== id) ?? others;
  const only = (g: Group, type: RepairType): Group => ({ size: g.size, repairs: g.repairs.filter((r) => typeOf(r) === type) });
  const usable = counts(measure);
  return {
    rows: members
      .map((m) => ({ id: m.id, name: m.name, href: m.href, value: measureOf(m, measure, per), repairs: m.repairs.filter(usable).length }))
      .sort((a, b) => (b.value ?? -1) - (a.value ?? -1)),
    mine: measureOf(me, measure, per),
    other: measureOf(other, measure, per),
    average: measureOf(others, measure, per),
    types: REPAIR_TYPES.map(({ id: type, label }) => ({ type, name: label, mine: measureOf(only(me, type), measure, per), other: measureOf(only(other, type), measure, per) }))
      .filter((x) => x.mine || x.other),
    mineRepairs: me.repairs.filter(usable).length,
    otherRepairs: other.repairs.filter(usable).length,
    noCost: [...me.repairs, ...other.repairs].filter((r) => r.status === 'done' && costOf(r) === null).length,
  };
}

const inside = (months: number, now: Day) => {
  const from = addMonths(now, -months);
  return (r: Repair) => repairDay(r) > from && repairDay(r) <= now;
};

/** Repairs are counted for every this many apartments, so big and small buildings compare fairly. */
export const PER_APARTMENTS = 10;

/** One building beside the others, sized by apartments. An empty `against` means the average of the others. */
export function compareBuildings(data: Data, id: string, measure: Measure, months: number, against = '', now: Day = today()): Comparison {
  const repairs = data.repairs.filter(inside(months, now));
  const members = data.buildings.map((b) => ({
    id: b.id, name: b.name, href: `building-${b.id}-compare`,
    repairs: repairs.filter((r) => r.buildingId === b.id),
    size: data.units.filter((u) => u.buildingId === b.id).length,
  }));
  return compare(members, id, against, measure, PER_APARTMENTS);
}

/** One apartment beside the others in its building. Work on the whole building is left out. */
export function compareUnits(data: Data, id: string, measure: Measure, months: number, now: Day = today()): Comparison {
  const repairs = data.repairs.filter(inside(months, now));
  const buildingId = data.units.find((u) => u.id === id)!.buildingId;
  const members = data.units.filter((u) => u.buildingId === buildingId).sort(byLabel).map((u) => ({
    id: u.id, name: t('Apt {label}', { label: u.label }), href: `unit-${u.id}-compare`,
    repairs: repairs.filter((r) => r.unitId === u.id),
    size: 1,
  }));
  return compare(members, id, '', measure, 1);
}

export function showValue(value: number | null, measure: Measure): string {
  if (value === null) return t('No data');
  if (measure === 'cost') return money(Math.round(value));
  const n = value.toLocaleString(locale(), { maximumFractionDigits: 1 });
  return measure === 'days' ? `${n} ${t(n === '1' ? 'day' : 'days')}` : n;
}

type Phrases = Record<'more' | 'even' | 'same' | 'times' | 'percentMore' | 'percentLess', string>;
/** Whole sentences, because Spanish puts the words in another order. */
const phrases: Record<Measure, Phrases> = {
  cost: {
    more: say('Repairs {at} {name} cost more than {others}'), even: say('Repairs {at} {name} cost the same as {others}'), same: say('Repairs {at} {name} cost about the same as {others}'),
    times: say('Repairs {at} {name} cost {n} times {others}'), percentMore: say('Repairs {at} {name} cost {n}% more than {others}'), percentLess: say('Repairs {at} {name} cost {n}% less than {others}'),
  },
  count: {
    more: say('{name} had more repairs than {others}'), even: say('{name} had as many repairs as {others}'), same: say('{name} had about as many repairs as {others}'),
    times: say('{name} had {n} times as many repairs as {others}'), percentMore: say('{name} had {n}% more repairs than {others}'), percentLess: say('{name} had {n}% fewer repairs than {others}'),
  },
  days: {
    more: say('Repairs {at} {name} took more time than {others}'), even: say('Repairs {at} {name} took as long as {others}'), same: say('Repairs {at} {name} took about as long as {others}'),
    times: say('Repairs {at} {name} took {n} times as long as {others}'), percentMore: say('Repairs {at} {name} took {n}% more time than {others}'), percentLess: say('Repairs {at} {name} took {n}% less time than {others}'),
  },
};

/** The sentence at the top. `at` is the English word before the place: at a building, in an apartment. */
export function compared(mine: number, other: number, measure: Measure, words: { name: string; others: string; at: 'in' | 'at' }): string {
  const ratio = mine / other;
  const [how, n]: [keyof Phrases, number] = !other ? [mine ? 'more' : 'even', 0]
    : ratio >= 0.9 && ratio <= 1.1 ? ['same', 0]
      : ratio >= 1.95 ? ['times', ratio >= 10 ? Math.round(ratio) : Number(ratio.toFixed(1))]
        : [ratio > 1 ? 'percentMore' : 'percentLess', Math.round(Math.abs(ratio - 1) * 100)];
  return t(phrases[measure][how], { ...words, at: t(words.at === 'in' ? 'in' : 'at'), n });
}
