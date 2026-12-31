import type { Data, Day, Repair } from '@/data/types';
import { money, plural, showDay, today } from './dates';
import { t } from './language';
import { codeName, costOf, isStuck } from './logic';
import { REPAIR_TYPES, typeOf, type RepairType } from './repairTypes';
import { repairDay } from './timeline';

/** Which repairs to list. A field that is left out doesn't limit anything. */
export interface Find {
  buildings?: string[];
  unit?: string;
  type?: RepairType;
  /** Every one of these has to be in the title or the details, in this or a similar word. */
  words?: string;
  worker?: string;
  state?: FindState;
  from?: Day;
  to?: Day;
  by?: GroupBy;
}
export const STATES = ['open', 'closed', 'urgent', 'late', 'unassigned'] as const;
export type FindState = (typeof STATES)[number];
export const GROUPS = ['building', 'unit', 'worker', 'type', 'year'] as const;
export type GroupBy = (typeof GROUPS)[number];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const oneOf = <T extends string>(list: readonly T[], v: string | null) => list.find((x) => x === v);

/** The page that lists them. Encoded twice, because the address is decoded once before a screen sees it. */
export function findRoute(f: Find): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v?.length) p.set(k, Array.isArray(v) ? v.join(',') : v);
  return `find-${encodeURIComponent(p.toString())}`;
}

/** Reads the address again. Anything in it that makes no sense is left out. */
export function readFind(text: string): Find {
  const p = new URLSearchParams(text);
  const day = (k: string) => (DAY.test(p.get(k) ?? '') ? p.get(k)! : undefined);
  const f: Find = {
    buildings: p.get('buildings')?.split(',').filter(Boolean), unit: p.get('unit') || undefined, type: oneOf(REPAIR_TYPES.map((t) => t.id), p.get('type')),
    words: p.get('words') || undefined, worker: p.get('worker') || undefined, state: oneOf(STATES, p.get('state')),
    from: day('from'), to: day('to'), by: oneOf(GROUPS, p.get('by')),
  };
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined)) as Find;
}

/** People write the same problem in different words, and some of them in Spanish. */
const SAME: string[][] = [
  ['leak', 'drip', 'fuga', 'gote'],
  ['clog', 'backed up', 'drain slow', 'slow drain', 'tapad', 'atasc'],
  ['fridge', 'refriger', 'nevera'],
  ['heat', 'boiler', 'furnace', 'calefac'],
  ['toilet', 'inodoro', 'excusado'],
  ['window', 'ventana'],
  ['door', 'puerta'],
  ['light', 'luz', 'luces'],
  ['roof', 'techo'],
  ['lock', 'cerradura'],
  ['sink', 'lavabo', 'fregadero'],
  ['shower', 'regadera', 'ducha'],
];
const stem = (w: string) => w.replace(/(ing|ed|ies|es|s)$/, (end) => (w.length - end.length >= 3 ? '' : end));
const alike = (word: string) => SAME.find((g) => g.some((x) => word.startsWith(x) || x === stem(word))) ?? [stem(word)];
/** True when the text has the word, or one that means the same. It must start a word there, so "eat" is not in "heater". */
export const hasWord = (text: string, word: string) => alike(word.toLowerCase()).some((x) => new RegExp(`(^|[^a-záéíóúñ0-9])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text));

const late = (r: Repair, now: Day) => r.status !== 'done' && (Boolean(r.stuck) || r.managerSays === 'no' || (r.status === 'scheduled' && r.scheduledOn !== null && r.scheduledOn < now) || isStuck(r, now));

/** The newest first. */
export function findRepairs(data: Data, f: Find, now: Day = today()): Repair[] {
  const words = f.words?.split(/\s+/).filter(Boolean) ?? [];
  const worker = f.worker?.toLowerCase();
  return data.repairs
    .filter((r) => (!f.buildings || f.buildings.includes(r.buildingId)) && (!f.unit || r.unitId === f.unit) && (!f.type || typeOf(r) === f.type)
      && (!worker || r.worker.toLowerCase() === worker || Boolean(r.earlier?.some((v) => v.worker.toLowerCase() === worker)))
      && (!f.state || (f.state === 'closed' ? r.status === 'done' : f.state === 'open' ? r.status !== 'done' : f.state === 'urgent' ? r.urgent && r.status !== 'done' : f.state === 'late' ? late(r, now) : r.status !== 'done' && !r.worker.trim()))
      && (!f.from || repairDay(r) >= f.from) && (!f.to || repairDay(r) <= f.to)
      && words.every((w) => hasWord(`${r.title} ${r.details}`, w)))
    .sort((a, b) => repairDay(b).localeCompare(repairDay(a)) || b.number - a.number);
}

export const spentOn = (list: Repair[]) => list.reduce((sum, r) => sum + (costOf(r) ?? 0), 0);

export interface Group { id: string; name: string; repairs: Repair[]; spent: number }

/** The most repairs first, except for years, which stay in order. */
export function groupRepairs(data: Data, list: Repair[], by: GroupBy): Group[] {
  const groups = new Map<string, Repair[]>();
  const keyOf = (r: Repair) => (by === 'building' ? r.buildingId : by === 'unit' ? r.unitId ?? `whole ${r.buildingId}` : by === 'worker' ? r.worker : by === 'type' ? typeOf(r) : repairDay(r).slice(0, 4));
  for (const r of list) groups.set(keyOf(r), [...(groups.get(keyOf(r)) ?? []), r]);
  const building = (r: Repair) => codeName(data.buildings.find((b) => b.id === r.buildingId));
  const name = (id: string, r: Repair) => (by === 'building' ? building(r) : by === 'unit' ? `${building(r)}, ${place(data, r)}` : by === 'worker' ? id || t('No worker written down') : by === 'type' ? typeName(id as RepairType) : id);
  return [...groups].map(([id, repairs]) => ({ id, name: name(id, repairs[0]), repairs, spent: spentOn(repairs) }))
    .sort((a, b) => (by === 'year' ? b.id.localeCompare(a.id) : b.repairs.length - a.repairs.length || b.spent - a.spent));
}

export const typeName = (id: RepairType) => t(REPAIR_TYPES.find((x) => x.id === id)!.label);
/** Where in the building, in the language on screen. */
export const place = (data: Data, r: Pick<Repair, 'unitId'>) => (r.unitId ? t('Apt {label}', { label: data.units.find((u) => u.id === r.unitId)?.label ?? '?' }) : t('Whole building'));

/** What each part of the search says, so a screen can show it and take it away again. */
export function partsOf(data: Data, f: Find): { key: 'buildings' | 'unit' | 'type' | 'words' | 'worker' | 'state' | 'dates'; text: string }[] {
  const names = f.buildings?.map((id) => codeName(data.buildings.find((b) => b.id === id)) || '?') ?? [];
  const states: Record<FindState, string> = { open: t('Still open#many'), closed: t('All closed'), urgent: t('Urgent#many'), late: t('Running late'), unassigned: t('Nobody assigned') };
  const parts: ReturnType<typeof partsOf> = [];
  if (f.words) parts.push({ key: 'words', text: `“${f.words}”` });
  if (f.type) parts.push({ key: 'type', text: typeName(f.type) });
  if (names.length && !f.unit) parts.push({ key: 'buildings', text: names.length > 3 ? plural(names.length, 'building') : names.join(', ') });
  if (f.unit) {
    const u = data.units.find((x) => x.id === f.unit);
    parts.push({ key: 'unit', text: `${codeName(data.buildings.find((b) => b.id === u?.buildingId)) || '?'}, ${place(data, { unitId: f.unit })}` });
  }
  if (f.worker) parts.push({ key: 'worker', text: f.worker });
  if (f.state) parts.push({ key: 'state', text: states[f.state] });
  if (f.from && f.from === f.to) parts.push({ key: 'dates', text: showDay(f.from) });
  else if (f.from && f.to) parts.push({ key: 'dates', text: t('{from} to {to}#days', { from: showDay(f.from), to: showDay(f.to) }) });
  else if (f.from) parts.push({ key: 'dates', text: t('Since {day}', { day: showDay(f.from) }) });
  else if (f.to) parts.push({ key: 'dates', text: t('Until {day}', { day: showDay(f.to) }) });
  return parts;
}

export function without(f: Find, key: ReturnType<typeof partsOf>[number]['key']): Find {
  const next = { ...f };
  if (key === 'dates') { delete next.from; delete next.to; } else delete next[key];
  return next;
}

/** One line on what was found, such as "5 repairs, 1 still open, $925 in material." */
export function summary(list: Repair[]): string {
  if (!list.length) return t('No repairs match.');
  const open = list.filter((r) => r.status !== 'done').length;
  const spent = spentOn(list);
  return `${[plural(list.length, 'repair'), open && t('{n} still open', { n: open }), spent && t('{money} in total', { money: money(spent) })].filter(Boolean).join(', ')}.`;
}
