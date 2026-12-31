import type { Building, Data, Day, Reminder, Repair, Unit } from '@/data/types';
import { policyAlerts } from './insurance';
import { addMonths, daysBetween, plural, relative, showDay, today } from './dates';

export const REMINDER_WARNING_DAYS = 30;
export const LEASE_WARNING_DAYS = 60;
export const STALE_REPAIR_DAYS = 7;
/** A job that a worker has, without a visit day, is asked about after this long. */
export const SLOW_REPAIR_DAYS = 14;

export interface Alert {
  id: string;
  level: 'late' | 'soon';
  title: string;
  detail: string;
  buildingId: string;
  href: string;
  /** Lower comes first. */
  rank: number;
  /** Only for repairs. */
  type?: Repair['type'];
}

export function unitName(data: Data, unitId: string | null): string {
  if (!unitId) return 'Whole building';
  return `Apt ${data.units.find((u) => u.id === unitId)?.label ?? '?'}`;
}

/** Everything the office should act on, most pressing first. */
export function getAlerts(data: Data, now: Day = today()): Alert[] {
  const alerts: Alert[] = policyAlerts(data, now);

  for (const r of data.reminders) {
    if (r.closed) continue;
    const left = daysBetween(now, r.dueOn);
    if (left > REMINDER_WARNING_DAYS) continue;
    alerts.push({
      id: `reminder-${r.id}`,
      level: left < 0 ? 'late' : 'soon',
      title: r.title,
      detail: `${left < 0 ? 'Was due' : 'Due'} ${relative(r.dueOn, now)}`,
      buildingId: r.buildingId,
      href: `building-${r.buildingId}-insurance`,
      rank: left,
    });
  }

  for (const u of data.units) {
    if (!leaseEnding(u, now)) continue;
    const left = daysBetween(now, u.leaseEndsOn!);
    alerts.push({
      id: `lease-${u.id}`,
      level: left < 0 ? 'late' : 'soon',
      title: `Lease ${left < 0 ? 'ended' : 'ending'}: ${u.tenant}`,
      detail: `Apt ${u.label}, ${relative(u.leaseEndsOn!, now)}`,
      buildingId: u.buildingId,
      href: `unit-${u.id}`,
      rank: left,
    });
  }

  for (const r of data.repairs) {
    if (r.status === 'done') continue;
    if (r.status === 'review') {
      alerts.push({
        id: `repair-${r.id}`,
        level: r.managerSays === 'no' ? 'late' : 'soon',
        title: `${r.managerSays === 'no' ? 'Not fixed' : 'Check and close'}: ${r.title}`,
        detail: `${unitName(data, r.unitId)}, ${r.managerSays === 'no' ? 'the manager says it is not fixed' : 'the worker is finished'}`,
        buildingId: r.buildingId,
        href: r.managerSays === 'no' ? `repair-${r.id}` : 'check',
        rank: -500,
      });
      continue;
    }
    const age = daysBetween(r.reportedOn, now);
    const missed = r.scheduledOn !== null && r.scheduledOn < now;
    const stale = r.status === 'new' ? age >= STALE_REPAIR_DAYS : isStuck(r, now);
    const sentBack = r.status === 'new' && r.sentBack !== '';
    const stuck = r.status === 'scheduled' && Boolean(r.stuck);
    if (!r.urgent && !missed && !stale && !sentBack && !stuck) continue;
    const planned = r.scheduledOn !== null && !missed;
    const detail = stuck
      ? `${r.worker || 'the worker'} can’t finish: ${r.stuck}`
      : missed
      ? `visit was ${showDay(r.scheduledOn!, false)}, not closed`
      : r.scheduledOn
        ? `urgent, visit ${relative(r.scheduledOn, now)}`
        : r.status === 'scheduled'
          ? `${r.urgent ? 'urgent, ' : ''}${r.worker ? `${r.worker} has it, not finished` : 'passed on, no worker yet'}${age > 0 ? ` after ${plural(age, 'day')}` : ''}`
          : sentBack
            ? 'still open, pass it on again'
            : `${r.urgent ? 'urgent, ' : ''}not passed on${age > 0 ? ` for ${plural(age, 'day')}` : ''}`;
    alerts.push({
      id: `repair-${r.id}`,
      level: (r.urgent && !planned) || missed || sentBack || stuck ? 'late' : 'soon',
      title: r.title,
      type: r.type,
      detail: `${unitName(data, r.unitId)}, ${detail}`,
      buildingId: r.buildingId,
      href: `repair-${r.id}`,
      rank: r.urgent ? -1000 - age : -age,
    });
  }

  return alerts.sort((a, b) => (a.level === b.level ? a.rank - b.rank : a.level === 'late' ? -1 : 1));
}

/** Urgent requests that nobody in the office has taken on, oldest first. */
export const waitingUrgent = (data: Data) =>
  data.repairs.filter((r) => r.urgent && r.status === 'new' && !r.sentBack && !r.seenBy).sort((a, b) => a.reportedOn.localeCompare(b.reportedOn) || a.number - b.number);

/** Passed on, with nobody or no news for too long. */
export const isStuck = (r: Repair, now: Day = today()) =>
  r.status === 'scheduled' && r.scheduledOn === null && daysBetween(r.reportedOn, now) >= (r.worker ? SLOW_REPAIR_DAYS : STALE_REPAIR_DAYS);

/** True from 60 days before the lease ends, for as long as the tenant is still listed. */
export const leaseEnding = (u: Unit, now: Day = today()) =>
  u.tenant !== '' && u.leaseEndsOn !== null && daysBetween(now, u.leaseEndsOn) <= LEASE_WARNING_DAYS;

/** Floor for labels such as 2B, 203 or 1204. Null when the label says nothing about a floor. */
export function floorOf(label: string): number | null {
  const m = label.trim().match(/^(\d+)([A-Za-z]*)$/);
  if (!m) return null;
  if (m[2]) return Number(m[1]);
  // Longer numbers are street numbers, not floors.
  return m[1].length === 3 || m[1].length === 4 ? Number(m[1].slice(0, -2)) : null;
}

export const byLabel = (a: Unit, b: Unit) =>
  a.label.localeCompare(b.label, 'en', { numeric: true, sensitivity: 'base' });

export const byName = (a: Building, b: Building) => a.name.localeCompare(b.name, 'en', { numeric: true });

/** Many buildings without insurance become one line, so they don't push everything else out of sight. */
export function groupUninsured(alerts: Alert[]): Alert[] {
  const [first, ...rest] = alerts.filter((a) => a.id.startsWith('uninsured'));
  if (rest.length < 2) return alerts;
  const one: Alert = { ...first, id: 'uninsured-all', title: `${rest.length + 1} buildings have no insurance on file`, detail: 'Add their policies to get renewal alerts', buildingId: '', href: 'insurance' };
  return alerts.flatMap((a) => (a === first ? one : rest.includes(a) ? [] : a));
}

/** The weekly check has its own page, so its jobs take one line among everything else. */
export function groupChecks(alerts: Alert[]): Alert[] {
  const [first, ...rest] = alerts.filter((a) => a.href === 'check');
  if (!rest.length) return alerts;
  const one: Alert = { ...first, id: 'check-all', title: `${rest.length + 1} finished jobs to check`, detail: 'Call the managers and close them', buildingId: '' };
  return alerts.flatMap((a) => (a === first ? one : rest.includes(a) ? [] : a));
}

/** A longer floor would run off the screen, so those buildings are drawn in even rows. */
const WIDEST = 12;

/** True when most labels say which floor they are on, such as 2B or 304. */
const tellFloors = (units: Unit[]) => units.filter((u) => floorOf(u.label) === null).length < units.length / 2;

/** Rows of units from the top floor down, as they'd look on the front of the building. Null when the labels don't say, or a floor is too long to draw. */
export function floors(units: Unit[]): Unit[][] | null {
  if (!tellFloors(units)) return null;
  const map = new Map<number, Unit[]>();
  const odd: Unit[] = [];
  for (const u of [...units].sort(byLabel)) {
    const f = floorOf(u.label);
    if (f === null) odd.push(u);
    else map.set(f, [...(map.get(f) ?? []), u]);
  }
  const rows = [...map.entries()].sort((a, b) => b[0] - a[0]).map(([, row]) => row);
  // Labels such as PH1 or Rear get a row of their own on top.
  const all = odd.length ? [odd, ...rows] : rows;
  return all.some((row) => row.length > WIDEST) ? null : all;
}

/** Even rows in plain order, for buildings whose labels don't say the floor. */
export function evenRows(units: Unit[]): Unit[][] {
  const perRow = Math.min(14, Math.max(2, Math.ceil(Math.sqrt(units.length * 1.3))));
  const sorted = [...units].sort(byLabel);
  return Array.from({ length: Math.ceil(sorted.length / perRow) }, (_, i) => sorted.slice(i * perRow, (i + 1) * perRow));
}

/** Many buildings have no name of their own and go by their address. This is empty for those, so it isn't shown twice. */
export const addressLine = (b: Building) => (b.address.trim().toLowerCase() === b.name.trim().toLowerCase() ? '' : b.address);

/**
 * Reads what people type for a list of apartments: "1A, 1B", "101-108", "Apt 3" or "#4".
 * Labels in known are already in use and stay as they are, even unusual ones such as "STORE 1" or "13937/1".
 */
export function parseUnits(text: string, known: string[] = []): string[] {
  const inUse = new Map(known.map((l) => [l.toLowerCase(), l]));
  const plain = (s: string) => s.replace(/\b(apartments?|apts?|units?)\b\.?/gi, ' ').replace(/#/g, ' ').replace(/(\w)\s*[-–]\s*(?=\w)/g, '$1-').trim();
  const words = text.split(/[,;\n]+/).flatMap((part) => {
    if (inUse.has(part.trim().toLowerCase())) return [part.trim()];
    const pieces = plain(part).split(/\s+/).filter(Boolean);
    // "1A 1B 2A" is three apartments, and "Store 2" is one.
    return pieces.every((w) => /^\d/.test(w)) ? pieces : [pieces.join(' ')];
  });
  const labels = words.flatMap((word) => {
    const same = inUse.get(word.toLowerCase());
    if (same) return [same];
    const numbers = word.match(/^(\d+)-(\d+)$/);
    if (numbers) {
      const [from, to] = [Number(numbers[1]), Number(numbers[2])];
      if (to > from && to - from < 300) return Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
    }
    const letters = word.match(/^(\d+)([a-z])-(\d+)?([a-z])$/i);
    if (letters && (!letters[3] || letters[3] === letters[1])) {
      const [from, to] = [letters[2], letters[4]].map((c) => c.toUpperCase().charCodeAt(0));
      if (to > from) return Array.from({ length: to - from + 1 }, (_, i) => letters[1] + String.fromCharCode(from + i));
    }
    return [/^\d+[a-z]$/.test(word) ? word.toUpperCase() : word];
  });
  const seen = new Set<string>();
  return labels.filter((l) => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()));
}

export type Light = 'off' | 'open' | 'urgent';

export function unitLight(data: Data, unitId: string): Light {
  const open = data.repairs.filter((r) => r.unitId === unitId && r.status !== 'done');
  if (open.some((r) => r.urgent)) return 'urgent';
  return open.length ? 'open' : 'off';
}

export interface HistoryItem {
  id: string;
  kind: 'repair' | 'insurance' | 'date';
  on: Day;
  title: string;
  detail: string;
  where: string;
  unitId: string | null;
  cost: number | null;
  open: boolean;
  repair?: Repair;
}

/** Everything spent on a repair, with the visits that did not fix it. Null when no cost was ever written down. */
export function costOf(r: Repair): number | null {
  const all = [...(r.earlier ?? []), r].flatMap((v) => v.cost ?? []);
  return all.length ? all.reduce((a, b) => a + b, 0) : null;
}

/** What the office still wants to know about a finished job. Only photos since the last failed try count. */
export function missingFrom(r: Repair): string[] {
  const since = r.earlier?.[r.earlier.length - 1]?.on ?? '';
  return [r.cost === null && 'material cost', r.hours == null && 'hours', !r.photos.some((p) => p.after && p.on >= since) && 'after photo'].filter((x) => x !== false);
}

/** All that happened to a building, or to one apartment when unitId is given, newest first. */
export function getHistory(data: Data, buildingId: string, unitId?: string): HistoryItem[] {
  const items: HistoryItem[] = data.repairs
    .filter((r) => r.buildingId === buildingId && (unitId === undefined || r.unitId === unitId))
    .map((r) => ({
      id: `repair-${r.id}`,
      kind: 'repair',
      on: r.doneOn ?? r.reportedOn,
      title: r.title,
      detail: r.workDone || r.details,
      where: unitName(data, r.unitId),
      unitId: r.unitId,
      cost: costOf(r),
      open: r.status !== 'done',
      repair: r,
    }));

  if (unitId === undefined) {
    for (const p of data.policies.filter((x) => x.buildingId === buildingId)) {
      items.push({
        id: `policy-${p.id}`,
        kind: 'insurance',
        on: p.startsOn,
        title: `${p.kind} insurance started`,
        detail: `${p.company}, until ${showDay(p.endsOn)}`,
        where: 'Insurance',
        unitId: null,
        cost: p.premium,
        open: false,
      });
    }
    for (const r of data.reminders.filter((x) => x.buildingId === buildingId)) {
      r.doneOn.forEach((on, i) =>
        items.push({
          id: `reminder-${r.id}-${i}`,
          kind: 'date',
          on,
          title: r.title,
          detail: 'Marked done',
          where: 'Whole building',
          unitId: null,
          cost: null,
          open: false,
        }),
      );
    }
  }
  return items.sort((a, b) => b.on.localeCompare(a.on) || b.id.localeCompare(a.id));
}

/** The next due date after finishing a repeating reminder. Skips dates that already passed. */
export function nextDue(r: Reminder, now: Day = today()): Day | null {
  if (!r.everyMonths) return null;
  let n = 1;
  while (addMonths(r.dueOn, r.everyMonths * n) <= now) n++;
  return addMonths(r.dueOn, r.everyMonths * n);
}

export interface Hit {
  id: string;
  title: string;
  detail: string;
  href: string;
}

/** One more than this comes back when there are more, so the screen can say so. */
export const MOST_HITS = 12;

export function search(data: Data, text: string): Hit[] {
  const words = text.toLowerCase().split(/\s+/).map((w) => w.replace(/^#(?=\d)/, '')).filter(Boolean);
  if (!words.length) return [];
  const match = (...fields: string[]) => {
    const all = fields.join(' ').toLowerCase();
    return words.every((w) => all.includes(w));
  };
  /** Lets 5550110 find 555-0110. */
  const digits = /^[\d\s()+.-]+$/.test(text) ? text.replace(/\D/g, '') : '';
  const building = (id: string) => data.buildings.find((b) => b.id === id) as Building;
  const hits: Hit[] = [];
  for (const b of data.buildings)
    if (match(b.code, b.name, b.address))
      hits.push({ id: b.id, title: b.name, detail: b.address, href: `building-${b.id}` });
  for (const u of data.units) {
    const b = building(u.buildingId);
    if (match('apt', u.label, u.tenant, u.phone, b.name, b.code) || (digits.length >= 4 && u.phone.replace(/\D/g, '').includes(digits)))
      hits.push({ id: u.id, title: `${b.name}, apt ${u.label}`, detail: [u.tenant || 'Vacant', u.phone].filter(Boolean).join(', '), href: `unit-${u.id}` });
  }
  for (const m of data.managers) {
    if (m.buildingIds.length && (match('manager', m.name) || (digits.length >= 4 && (m.phone ?? '').replace(/\D/g, '').includes(digits))))
      hits.push({ id: m.id, title: m.name, detail: `Manager${m.phone ? `, ${m.phone}` : ''}, ${m.buildingIds.map((id) => building(id)?.name).filter(Boolean).join(', ')}`, href: `building-${m.buildingIds[0]}` });
  }
  // Open ones first, then the newest.
  for (const r of [...data.repairs].sort((x, y) => Number(x.status === 'done') - Number(y.status === 'done') || (y.doneOn ?? y.reportedOn).localeCompare(x.doneOn ?? x.reportedOn))) {
    const b = building(r.buildingId);
    if (match(String(r.number), r.title, r.details, r.workDone, r.worker, unitName(data, r.unitId), b.name))
      hits.push({
        id: r.id,
        title: r.title,
        detail: `${b.name}, ${unitName(data, r.unitId)}, ${r.status === 'done' ? `closed, ${showDay(r.doneOn!)}` : 'open'}${r.worker && `, ${r.worker}`}`,
        href: `repair-${r.id}`,
      });
  }
  for (const p of data.policies) {
    const b = building(p.buildingId);
    if (match('insurance', p.kind, p.company, p.policyNumber, b.name))
      hits.push({
        id: p.id,
        title: `${p.kind} insurance`,
        detail: `${b.name}, ${p.company}, until ${showDay(p.endsOn)}`,
        href: `building-${b.id}-insurance`,
      });
  }
  return hits.slice(0, MOST_HITS + 1);
}

/** Everyone who has done a repair, the ones used most first. */
export function workersOf(data: Data): string[] {
  const uses = new Map<string, number>((data.workers ?? []).map((w) => [w.name, 0]));
  for (const r of data.repairs) if (r.worker) uses.set(r.worker, (uses.get(r.worker) ?? 0) + 1);
  return [...uses].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}
