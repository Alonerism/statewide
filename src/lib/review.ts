import type { Building, Data, Day, Photo, Repair, Unit } from '@/data/types';
import { addMonths, daysBetween, today } from './dates';
import { say } from './language';
import { REPAIR_TYPES, typeOf, type RepairType } from './repairTypes';
import { repairDay } from './timeline';

// What the office looks up on the Review page: photos and receipts, workers, and buildings.

export type ReviewTab = 'photos' | 'workers' | 'buildings';
export type PhotoKind = 'before' | 'after' | 'receipt';

/** Everything picked on the page. It all sits in the address, so a link opens exactly this. */
export interface ReviewPick {
  tab: ReviewTab;
  kind: PhotoKind | '';
  building: string;
  /** An apartment's id, or 'whole' for work on the building itself. */
  unit: string;
  worker: string;
  type: RepairType | '';
  /** How far back to look. 0 is everything. */
  months: number;
  /** Exact dates, both included. With either of them, months doesn't count. */
  from: Day;
  to: Day;
  /** Photos stand by building and apartment, or by month. */
  by: '' | 'date';
}

export type Span = Pick<ReviewPick, 'months' | 'from' | 'to'>;

export const PERIODS = [1, 3, 12, 36, 0] as const;
const isDay = (s: string | null): s is Day => /^\d{4}-\d\d-\d\d$/.test(s ?? '');
const usualMonths = (tab: ReviewTab) => (tab === 'photos' ? 0 : 12);

/**
 * Reads an address such as "review-photos?kind=after&building=b1&months=12". Anything unknown is left out.
 * The fields are those of ReviewPick, and all of them can be missing.
 */
export function readReview(route: string): ReviewPick {
  const [page, query = ''] = route.split(/\?(.*)/s);
  const name = page.split('-')[1];
  const tab: ReviewTab = name === 'workers' || name === 'photos' ? name : 'buildings';
  const q = new URLSearchParams(query);
  const kind = q.get('kind');
  const months = q.get('months');
  const [from, to] = [q.get('from'), q.get('to')];
  return {
    tab,
    kind: kind === 'before' || kind === 'after' || kind === 'receipt' ? kind : '',
    building: q.get('building') ?? '',
    unit: q.get('unit') ?? '',
    worker: q.get('worker') ?? '',
    type: REPAIR_TYPES.find((t) => t.id === q.get('type'))?.id ?? '',
    months: PERIODS.find((m) => String(m) === months) ?? usualMonths(tab),
    from: isDay(from) ? from : '',
    to: isDay(to) ? to : '',
    by: q.get('by') === 'date' ? 'date' : '',
  };
}

/** The address for a pick, without the #. */
export function reviewAddress(pick: Partial<ReviewPick>): string {
  const { tab = 'photos', months, ...rest } = pick;
  const q = new URLSearchParams(Object.entries(rest).filter(([, v]) => v !== ''));
  if (months !== undefined && months !== usualMonths(tab)) q.set('months', String(months));
  const query = q.toString();
  // The page's address is decoded once before it gets here, so a name such as "Smith & Sons" is encoded twice.
  return `review-${tab}${query && `?${encodeURIComponent(query)}`}`;
}

/** The office knows buildings by their code. Those without one come last. */
export const byCode = (a: Building, b: Building) =>
  Number(!a.code) - Number(!b.code) || a.code.localeCompare(b.code, 'en', { numeric: true }) || a.name.localeCompare(b.name, 'en', { numeric: true });
export const withCode = (b: Building | undefined) => [b?.code, b?.name].filter(Boolean).join(' · ');

/** Names are typed by hand, so "manny " and "Manny" are one person. */
export const sameName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

function inside({ months, from, to }: Span, now: Day) {
  if (from || to) return (day: Day) => day >= from && (!to || day <= to);
  const after = months ? addMonths(now, -months) : '';
  return (day: Day) => day > after && day <= now;
}

// Photos and receipts

export interface Shot {
  photo: Photo;
  kind: PhotoKind;
  repair: Repair;
  building: Building | undefined;
  unit: Unit | undefined;
  /** Who had the job when it was taken. */
  worker: string;
}

/** After a failed try someone else may take over. Their pictures are not the first worker's. */
const workerThen = (r: Repair, on: Day) => r.earlier?.find((v) => on <= v.on)?.worker || r.worker;

/** Every photo and receipt, newest first. */
export function allShots(data: Data): Shot[] {
  const buildings = new Map(data.buildings.map((b) => [b.id, b]));
  const units = new Map(data.units.map((u) => [u.id, u]));
  return data.repairs
    .flatMap((repair) => {
      const shot = (photo: Photo, kind: PhotoKind): Shot => ({
        photo, kind, repair, building: buildings.get(repair.buildingId), unit: repair.unitId ? units.get(repair.unitId) : undefined, worker: workerThen(repair, photo.on),
      });
      return [...repair.photos.map((p) => shot(p, p.after ? 'after' : 'before')), ...(repair.receipts ?? []).map((p) => shot(p, 'receipt'))];
    })
    .sort((a, b) => b.photo.on.localeCompare(a.photo.on) || b.repair.number - a.repair.number);
}

/** Leaves out the kind, so the page can count each kind. */
export function pickShots(shots: Shot[], pick: ReviewPick, now: Day = today()): Shot[] {
  const recent = inside(pick, now);
  return shots.filter((s) =>
    (!pick.building || s.repair.buildingId === pick.building) &&
    (!pick.unit || (pick.unit === 'whole' ? s.repair.unitId === null : s.repair.unitId === pick.unit)) &&
    (!pick.worker || sameName(s.worker) === sameName(pick.worker)) &&
    (!pick.type || typeOf(s.repair) === pick.type) &&
    recent(s.photo.on));
}

export interface Album {
  id: string;
  building: Building | undefined;
  /** Set when the album is one apartment. Empty for work on the whole building. */
  unit: Unit | undefined;
  shots: Shot[];
}

/** One album for each building, or for each apartment once a building is picked. Newest first inside. */
export function albumsOf(shots: Shot[], byUnit: boolean): Album[] {
  const albums = new Map<string, Album>();
  for (const s of shots) {
    const id = byUnit ? s.repair.unitId ?? 'whole' : s.repair.buildingId;
    const album = albums.get(id) ?? { id, building: s.building, unit: byUnit ? s.unit : undefined, shots: [] };
    album.shots.push(s);
    albums.set(id, album);
  }
  // Work on the whole building comes before its apartments.
  return [...albums.values()].sort((a, b) =>
    byUnit ? Number(b.id === 'whole') - Number(a.id === 'whole') || (a.unit?.label ?? '').localeCompare(b.unit?.label ?? '', 'en', { numeric: true })
      : a.building && b.building ? byCode(a.building, b.building) : Number(!a.building) - Number(!b.building));
}

// Fair comparisons. A difference is only named when chance alone would show it less than 1 time in 20.

const CHANCE = 0.05;
/** With fewer jobs to go by than this, nobody is judged. */
export const ENOUGH = 5;
/** Others need this many jobs of the same kind to say what is usual for it. */
const OTHERS = 3;

export type Verdict = 'more' | 'less' | 'usual' | 'few';

/** The chance of k or more out of n. */
export function atLeast(k: number, n: number, p: number): number {
  let term = (1 - p) ** n;
  let below = 0;
  for (let i = 0; i < k; i++) {
    below += term;
    term *= ((n - i) / (i + 1)) * (p / (1 - p));
  }
  return Math.max(0, 1 - below);
}

/** The chance of k or more when this many are expected. */
export function atLeastOf(k: number, expected: number): number {
  let term = Math.exp(-expected);
  let below = 0;
  for (let i = 0; i < k; i++) {
    below += term;
    term *= expected / (i + 1);
  }
  return Math.max(0, 1 - below);
}

export function median(list: number[]): number | null {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Workers

/** One time that a worker said a job was finished. */
export interface Job {
  repair: Repair;
  worker: string;
  on: Day;
  /** It was not fixed after all, or had to be opened again. */
  cameBack: boolean;
  why: string;
  cost: number | null;
  hours: number | null;
  /** From the day they were sent the job. */
  days: number | null;
}

export function jobsOf(r: Repair): Job[] {
  const list: Job[] = (r.earlier ?? []).map((v) => ({ repair: r, worker: v.worker, on: v.on, cameBack: true, why: v.why, cost: v.cost, hours: v.hours, days: null }));
  const on = r.finishedOn ?? r.doneOn;
  if ((r.status === 'review' || r.status === 'done') && on) {
    const no = r.status === 'review' && r.managerSays === 'no';
    list.push({
      repair: r, worker: r.worker, on, cameBack: no, why: no ? say('The manager says it is not fixed.') : '', cost: r.cost, hours: r.hours ?? null,
      days: r.toldOn && r.toldOn <= on ? daysBetween(r.toldOn, on) : null,
    });
  }
  return list;
}

export type Figure = 'days' | 'hours' | 'cost';
export interface Judged {
  /** The middle one of all their jobs, so one odd job changes little. */
  typical: number | null;
  verdict: Verdict;
}
export interface WorkerRow {
  name: string;
  jobs: Job[];
  cameBack: number;
  back: Verdict;
  figures: Record<Figure, Judged>;
  types: { type: RepairType; count: number }[];
}

const kindOf = (j: Job) => typeOf(j.repair);

/** Each job is held against what others need for the same kind of repair, so a roofer is not compared with a locksmith. */
function judge(mine: Job[], others: Job[], figure: Figure): Judged {
  const usual = new Map(REPAIR_TYPES.map((t) => {
    const list = others.filter((j) => kindOf(j) === t.id).flatMap((j) => j[figure] ?? []);
    return [t.id, list.length >= OTHERS ? median(list) : null] as const;
  }));
  let above = 0;
  let below = 0;
  let same = 0;
  for (const j of mine) {
    const other = usual.get(kindOf(j)) ?? null;
    const value = j[figure];
    if (value === null || other === null) continue;
    if (value > other) above++;
    else if (value < other) below++;
    else same++;
  }
  const verdict = above + below + same < ENOUGH ? 'few'
    : above && atLeast(above, above + below, 0.5) <= CHANCE ? 'more'
      : below && atLeast(below, above + below, 0.5) <= CHANCE ? 'less' : 'usual';
  return { typical: median(mine.flatMap((j) => j[figure] ?? [])), verdict };
}

function judgeBack(mine: Job[], others: Job[]): Verdict {
  let n = 0;
  let expected = 0;
  let back = 0;
  for (const j of mine) {
    const same = others.filter((o) => kindOf(o) === kindOf(j));
    if (same.length < OTHERS) continue;
    n++;
    // Half a job is added, so three good jobs by others don't mean that nothing may ever go wrong.
    expected += (same.filter((o) => o.cameBack).length + 0.5) / (same.length + 1);
    if (j.cameBack) back++;
  }
  if (n < ENOUGH) return 'few';
  const p = expected / n;
  if (back && atLeast(back, n, p) <= CHANCE) return 'more';
  return 1 - atLeast(back + 1, n, p) <= CHANCE ? 'less' : 'usual';
}

/** Everyone who finished a job in this time, those with the most jobs first. */
export function reviewWorkers(data: Data, span: Span, type: RepairType | '' = '', now: Day = today()): { rows: WorkerRow[]; unnamed: number } {
  const recent = inside(span, now);
  const jobs = data.repairs.flatMap(jobsOf).filter((j) => recent(j.on) && (!type || kindOf(j) === type));
  const named = new Map<string, Job[]>();
  for (const j of jobs) if (j.worker.trim()) named.set(sameName(j.worker), [...(named.get(sameName(j.worker)) ?? []), j]);
  const onList = new Map((data.workers ?? []).map((w) => [sameName(w.name), w.name]));
  const rows = [...named].map(([id, list]): WorkerRow => {
    const mine = list.sort((a, b) => b.on.localeCompare(a.on) || b.repair.number - a.repair.number);
    const others = jobs.filter((j) => j.worker.trim() && sameName(j.worker) !== id);
    return {
      name: onList.get(id) ?? mine[0].worker.trim(),
      jobs: mine,
      cameBack: mine.filter((j) => j.cameBack).length,
      back: judgeBack(mine, others),
      figures: { days: judge(mine, others, 'days'), hours: judge(mine, others, 'hours'), cost: judge(mine, others, 'cost') },
      types: REPAIR_TYPES.map((t) => ({ type: t.id, count: mine.filter((j) => kindOf(j) === t.id).length })).filter((t) => t.count).sort((a, b) => b.count - a.count),
    };
  });
  return { rows: rows.sort((a, b) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name)), unnamed: jobs.filter((j) => !j.worker.trim()).length };
}

// Buildings and apartments

export interface Cell {
  type: RepairType;
  repairs: Repair[];
  /** 0 is usual or less for a building of this size, 3 is far more. */
  level: 0 | 1 | 2 | 3;
  /** Set when the difference is too big for chance. */
  stands: 'more' | 'less' | null;
  /** How unlikely that would be by chance. Lower is stronger. */
  chance: number;
}
export interface BuildingRow {
  building: Building;
  size: number;
  cells: Cell[];
  total: Repair[];
}

/** So many cells are looked at that a stricter line is needed. */
const RARE = 0.01;
const LEAST = 4;

function cell(type: RepairType, repairs: Repair[], expected: number): Cell {
  const n = repairs.length;
  // Two are added on both sides, so one repair in a small building doesn't light up.
  const ratio = (n + 2) / (expected + 2);
  const more = atLeastOf(n, expected);
  const less = 1 - atLeastOf(n + 1, expected);
  const stands = n >= LEAST && more <= RARE ? 'more' : less <= RARE ? 'less' : null;
  return { type, repairs, level: n < 2 || ratio < 1.25 ? 0 : ratio < 1.6 ? 1 : ratio < 2.1 ? 2 : 3, stands, chance: stands === 'less' ? less : more };
}

/** A row for each building and a cell for each kind of repair, held against the other buildings by number of apartments. */
export function reviewBuildings(data: Data, span: Span, now: Day = today()): BuildingRow[] {
  const recent = inside(span, now);
  const repairs = data.repairs.filter((r) => recent(repairDay(r)));
  const size = new Map(data.buildings.map((b) => [b.id, Math.max(1, data.units.filter((u) => u.buildingId === b.id).length)]));
  const all = [...size.values()].reduce((a, b) => a + b, 0);
  return data.buildings.map((building) => {
    const mine = size.get(building.id)!;
    const here = repairs.filter((r) => r.buildingId === building.id);
    return {
      building, size: mine, total: here,
      cells: REPAIR_TYPES.map((t) => {
        const ofType = repairs.filter((r) => typeOf(r) === t.id);
        const own = ofType.filter((r) => r.buildingId === building.id);
        // Without another building there is nothing to hold it against.
        return cell(t.id, own, all > mine ? ((ofType.length - own.length) / (all - mine)) * mine : own.length);
      }),
    };
  }).sort((a, b) => b.total.length / b.size - a.total.length / a.size || a.building.name.localeCompare(b.building.name));
}

export interface UnitRow {
  unit: Unit;
  building: Building;
  repairs: Repair[];
  types: { type: RepairType; count: number }[];
}

/** Apartments that keep needing work, the most first. One repair alone is nothing to list. */
export function reviewUnits(data: Data, span: Span, type: RepairType | '' = '', now: Day = today()): UnitRow[] {
  const recent = inside(span, now);
  const buildings = new Map(data.buildings.map((b) => [b.id, b]));
  const byUnit = new Map<string, Repair[]>();
  for (const r of data.repairs)
    if (r.unitId && recent(repairDay(r)) && (!type || typeOf(r) === type)) byUnit.set(r.unitId, [...(byUnit.get(r.unitId) ?? []), r]);
  return data.units
    .flatMap((unit): UnitRow[] => {
      const repairs = (byUnit.get(unit.id) ?? []).sort((a, b) => repairDay(b).localeCompare(repairDay(a)));
      const building = buildings.get(unit.buildingId);
      if (repairs.length < 2 || !building) return [];
      return [{ unit, building, repairs, types: REPAIR_TYPES.map((t) => ({ type: t.id, count: repairs.filter((r) => typeOf(r) === t.id).length })).filter((t) => t.count).sort((a, b) => b.count - a.count) }];
    })
    .sort((a, b) => b.repairs.length - a.repairs.length || b.types[0].count - a.types[0].count || a.unit.id.localeCompare(b.unit.id));
}
