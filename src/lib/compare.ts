import type { Data, Day, Repair } from '@/data/types';
import { addMonths, daysBetween, money, today } from './dates';
import { byLabel, costOf } from './logic';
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
    types: REPAIR_TYPES.map((t) => ({ type: t.id, name: t.label, mine: measureOf(only(me, t.id), measure, per), other: measureOf(only(other, t.id), measure, per) }))
      .filter((t) => t.mine || t.other),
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
    id: u.id, name: `Apt ${u.label}`, href: `unit-${u.id}-compare`,
    repairs: repairs.filter((r) => r.unitId === u.id),
    size: 1,
  }));
  return compare(members, id, '', measure, 1);
}

export function showValue(value: number | null, measure: Measure): string {
  if (value === null) return 'No data';
  if (measure === 'cost') return money(Math.round(value));
  const n = value.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return measure === 'days' ? `${n} ${n === '1' ? 'day' : 'days'}` : n;
}

/** "about the same", "half", "twice" and so on, for the sentence at the top. */
export function inWords(mine: number, other: number): string {
  if (!other) return mine ? 'more than' : 'the same as';
  const ratio = mine / other;
  if (ratio >= 0.9 && ratio <= 1.1) return 'about the same as';
  if (ratio >= 1.95) return `${ratio >= 10 ? Math.round(ratio) : Number(ratio.toFixed(1))} times`;
  return `${Math.round(Math.abs(ratio - 1) * 100)}% ${ratio > 1 ? 'more than' : 'less than'}`;
}
