import type { Data, Day, Repair } from '@/data/types';
import { addMonths, showDay, today } from './dates';
import { unitName } from './logic';
import { titleShown } from './problems';
import { REPAIR_TYPES, typeOf, type RepairType } from './repairTypes';

export const VIEWS = ['list', 'workers', 'calendar', 'closed'] as const;
export type RepairsView = (typeof VIEWS)[number];
export const MONTHS = [1, 3, 6, 12, 0] as const;
export const SPLITS = ['', 'building', 'unit', 'worker', 'type', 'year'] as const;

/** Everything picked on the Repairs page. The address holds it, so Back brings it all back. */
export interface Pick {
  building: string;
  worker: string;
  type: RepairType | '';
  /** How far back to look. 0 is everything. */
  months: number;
  /** One list, or a part for each building, worker and so on. */
  by: (typeof SPLITS)[number];
  text: string;
}
export const NOTHING: Pick = { building: '', worker: '', type: '', months: 0, by: '', text: '' };

export const viewOf = (route: string): RepairsView => VIEWS.find((v) => route.split('?')[0] === `repairs-${v}`) ?? 'list';

export function readPick(route: string): Pick {
  const q = new URLSearchParams(route.split(/\?(.*)/s)[1] ?? '');
  return {
    building: q.get('building') ?? '', worker: q.get('worker') ?? '', text: q.get('text') ?? '',
    type: REPAIR_TYPES.find((x) => x.id === q.get('type'))?.id ?? '',
    months: MONTHS.find((m) => String(m) === q.get('months')) ?? 0,
    by: SPLITS.find((s) => s === q.get('by')) ?? '',
  };
}

/** The route of a view with what is picked. Only All closed has more than the building. */
export function routeOf(view: RepairsView, pick: Pick): string {
  const kept = view === 'closed' ? pick : { building: pick.building };
  const q = new URLSearchParams(Object.entries(kept).filter(([, v]) => v).map(([k, v]) => [k, String(v)])).toString();
  return (view === 'list' ? 'repairs' : `repairs-${view}`) + (q && `${view === 'list' ? '-list' : ''}?${q}`);
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Everyone who worked on it, also on an earlier try. */
export const workersOn = (r: Repair) => [r.worker, ...(r.earlier ?? []).map((v) => v.worker)].filter(Boolean);

/** Closed repairs that fit everything that is picked, the newest first. */
export function closedRepairs(data: Data, pick: Pick, now: Day = today()): Repair[] {
  const words = pick.text.toLowerCase().split(/\s+/).map((w) => w.replace(/^#(?=\d)/, '')).filter(Boolean);
  const after = pick.months ? addMonths(now, -pick.months) : '';
  const buildings = new Map(data.buildings.map((b) => [b.id, `${b.code} ${b.name}`]));
  return data.repairs
    .filter((r) => r.status === 'done' && (!pick.building || r.buildingId === pick.building) && (!pick.type || typeOf(r) === pick.type)
      && (!pick.worker || workersOn(r).some((w) => sameName(w, pick.worker))) && r.doneOn! > after)
    .filter((r) => {
      if (!words.length) return true;
      const all = [r.number, r.title, titleShown(r.title), r.details, r.workDone, ...workersOn(r), buildings.get(r.buildingId), unitName(data, r.unitId), showDay(r.doneOn!)].join(' ').toLowerCase();
      // "7" is worker 7 or apartment 7, not every address with a 7 in it.
      return words.every((w) => (/^\d+$/.test(w) ? new RegExp(`(^|\\D)${w}(\\D|$)`).test(all) : all.includes(w)));
    })
    .sort((a, b) => b.doneOn!.localeCompare(a.doneOn!) || b.number - a.number);
}
