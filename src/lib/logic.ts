import type { Building, Data, Day, Reminder, Repair, Unit } from '@/data/types';
import { policyAlerts } from './insurance';
import { addMonths, daysBetween, plural, relative, showDay, today } from './dates';
import { t } from './language';
import { titleShown } from './problems';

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
  if (!unitId) return t('Whole building');
  return t('Apt {label}', { label: data.units.find((u) => u.id === unitId)?.label ?? '?' });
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
      detail: t(left < 0 ? 'Was due {when}' : 'Due {when}', { when: relative(r.dueOn, now) }),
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
      title: t(left < 0 ? 'Lease ended: {name}' : 'Lease ending: {name}', { name: u.tenant }),
      detail: `${unitName(data, u.id)}, ${relative(u.leaseEndsOn!, now)}`,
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
        title: `${r.managerSays === 'no' ? t('Not fixed') : t('Check and close')}: ${titleShown(r.title)}`,
        detail: `${unitName(data, r.unitId)}, ${r.managerSays === 'no' ? t('the manager says it is not fixed') : t('the worker is finished')}`,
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
    const urgent = r.urgent && t('urgent');
    const detail = stuck
      ? t('{name} can’t finish: {why}', { name: r.worker || t('the worker'), why: r.stuck! })
      : missed
        ? t('visit was {day}, not closed', { day: showDay(r.scheduledOn!, false) })
        : r.scheduledOn
          ? t('urgent, visit {when}', { when: relative(r.scheduledOn, now) })
          : r.status === 'scheduled'
            ? [urgent, r.worker ? t('{name} has it, not finished', { name: r.worker }) : t('no worker yet'), age > 0 && t('sent {when}', { when: relative(r.reportedOn, now) })].filter(Boolean).join(', ')
            : sentBack
              ? t('still open, send it out again')
              : [urgent, age > 0 ? t('not sent out for {days}', { days: plural(age, 'day') }) : t('not sent out')].filter(Boolean).join(', ');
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

/** Put away by the person who picks the workers. A worker who can't finish brings the job back. */
export const isPutAway = (r: Repair) => r.status === 'scheduled' && Boolean(r.putAwayOn) && !r.stuck;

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

/** The order for every list of buildings: by the office's own code. Those without one come last, by name. */
export const byName = (a: Building, b: Building) =>
  Number(!a.code.trim()) - Number(!b.code.trim()) || a.code.trim().localeCompare(b.code.trim(), 'en', { numeric: true }) || a.name.localeCompare(b.name, 'en', { numeric: true });

/** "690 · 9040 Main St", for dropdowns, messages and sentences. On a page, use <BuildingName>. No code, no number. */
export const codeName = (b: Pick<Building, 'code' | 'name'> | undefined) => (b ? [b.code.trim(), b.name].filter(Boolean).join(' · ') : '');

/** Many buildings without insurance become one line, so they don't push everything else out of sight. */
export function groupUninsured(alerts: Alert[]): Alert[] {
  const [first, ...rest] = alerts.filter((a) => a.id.startsWith('uninsured'));
  if (rest.length < 2) return alerts;
  const one: Alert = { ...first, id: 'uninsured-all', title: t('{n} buildings have no insurance on file', { n: rest.length + 1 }), detail: t('Add their policies to get renewal alerts'), buildingId: '', href: 'insurance' };
  return alerts.flatMap((a) => (a === first ? one : rest.includes(a) ? [] : a));
}

/** The weekly check has its own page, so its jobs take one line among everything else. */
export function groupChecks(alerts: Alert[]): Alert[] {
  const [first, ...rest] = alerts.filter((a) => a.href === 'check');
  if (!rest.length) return alerts;
  const one: Alert = { ...first, id: 'check-all', title: t('{n} finished jobs to check', { n: rest.length + 1 }), detail: t('Call the managers and close them'), buildingId: '' };
  return alerts.flatMap((a) => (a === first ? one : rest.includes(a) ? [] : a));
}

/** A longer floor would run off the screen, so those buildings are drawn in even rows. */
const WIDEST = 12;

/** True when most labels say which floor they are on, such as 2B or 304. */
const tellFloors = (units: Unit[]) => units.filter((u) => floorOf(u.label) === null).length < units.length / 2;

/** Rows of units from the top floor down, as they'd look on the front of the building. Null when the labels don't say, or a floor is too long to draw. */
export function floors(units: Unit[], widest = WIDEST): Unit[][] | null {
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
  return all.some((row) => row.length > widest) ? null : all;
}

/** The room for windows across a building's page, on the smallest computer, in pixels. */
const ROOM = 840;
export const WINDOW_GAP = 9;
const LONGEST_ROW = 16;
const MOST_ROWS = 7;
/** What the longest label of these units needs. */
export const windowWidth = (units: Unit[]) => Math.max(2, ...units.map((u) => u.label.length)) * 10 + 7;

/**
 * The rows of a drawn front, so that the whole building fits on one screen: its real floors, or else as many windows side by side as look like a building.
 * A long floor goes in two or three rows, so its numbers stay together. So does one over twice as long as another, which would look flat.
 */
export function frontRows(units: Unit[]): Unit[][] {
  const most = Math.min(LONGEST_ROW, Math.floor(ROOM / (windowWidth(units) + WINDOW_GAP)));
  const inRows = (list: Unit[], each: number) => Array.from({ length: Math.ceil(list.length / each) }, (_, i) => list.slice(i * each, (i + 1) * each));
  const levels = floors(units, Infinity);
  const longest = Math.max(0, ...(levels ?? []).map((floor) => floor.length));
  const uneven = !!levels && levels.length < 3 && levels[0].length * 2 < longest;
  const widest = uneven ? Math.min(most, Math.ceil(longest / 2)) : most;
  const real = levels?.flatMap((floor) => inRows(floor, Math.ceil(floor.length / Math.ceil(floor.length / widest))));
  if (real && real.length <= MOST_ROWS) return real;
  return inRows([...units].sort(byLabel), Math.min(most, Math.max(2, Math.ceil(Math.sqrt(units.length * 1.7)), Math.ceil(units.length / MOST_ROWS))));
}

/** True when the top floor is much shorter than the rest. It is drawn as a smaller block on the roof. */
export const hasCrown = (rows: Unit[][]) => rows.length > 1 && rows[0].length * 1.6 < Math.max(...rows.map((r) => r.length));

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

/** What the office still wants to know about a finished job. Photos are welcome, but a job without them is complete. */
export function missingFrom(r: Repair): string[] {
  return [r.cost === null && t('material cost'), r.hours == null && t('hours')].filter((x) => x !== false);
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
        title: t('{kind} insurance started', { kind: t(p.kind) }),
        detail: t('{company}, until {day}', { company: p.company, day: showDay(p.endsOn) }),
        where: t('Insurance'),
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
          detail: t('Marked done'),
          where: t('Whole building'),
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
      hits.push({ id: b.id, title: codeName(b), detail: b.address, href: `building-${b.id}` });
  for (const u of data.units) {
    const b = building(u.buildingId);
    if (match('apt apto', u.label, u.tenant, u.phone, b.name, b.code) || (digits.length >= 4 && u.phone.replace(/\D/g, '').includes(digits)))
      hits.push({ id: u.id, title: t('{building}, apt {label}', { building: codeName(b), label: u.label }), detail: [u.tenant || t('Vacant'), u.phone].filter(Boolean).join(', '), href: `unit-${u.id}` });
  }
  for (const m of data.managers) {
    if (m.buildingIds.length && (match('manager encargado', m.name) || (digits.length >= 4 && (m.phone ?? '').replace(/\D/g, '').includes(digits))))
      hits.push({ id: m.id, title: m.name, detail: [t('Manager'), m.phone, ...m.buildingIds.map((id) => codeName(building(id)))].filter(Boolean).join(', '), href: `building-${m.buildingIds[0]}` });
  }
  // Open ones first, then the newest.
  for (const r of [...data.repairs].sort((x, y) => Number(x.status === 'done') - Number(y.status === 'done') || (y.doneOn ?? y.reportedOn).localeCompare(x.doneOn ?? x.reportedOn))) {
    const b = building(r.buildingId);
    if (match(String(r.number), r.title, titleShown(r.title), r.details, r.workDone, r.worker, unitName(data, r.unitId), b.name, b.code))
      hits.push({
        id: r.id,
        title: r.title,
        detail: `${codeName(b)}, ${unitName(data, r.unitId)}, ${r.status === 'done' ? t('closed, {day}', { day: showDay(r.doneOn!) }) : t('open')}${r.worker && `, ${r.worker}`}`,
        href: `repair-${r.id}`,
      });
  }
  for (const p of data.policies) {
    const b = building(p.buildingId);
    if (match('insurance seguro', p.kind, t(p.kind), p.company, p.policyNumber, b.name, b.code))
      hits.push({
        id: p.id,
        title: t('{kind} insurance', { kind: t(p.kind) }),
        detail: `${codeName(b)}, ${t('{company}, until {day}', { company: p.company, day: showDay(p.endsOn) })}`,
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

/** The jobs a worker can have on their phone, the ones that were sent first. */
export const jobsOut = (data: Data): Repair[] =>
  data.repairs.filter((r) => r.status === 'scheduled' && r.worker).sort((a, b) => Number(Boolean(b.toldOn)) - Number(Boolean(a.toldOn)));

/** What a call link dials. People also type words behind a number, such as "(work)", and a phone would dial the letters. */
export const callLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

/** The day the last tenant left. Null when someone lives there, or when nobody wrote it down. */
export const vacantSince = (u: Unit): Day | null => (u.tenant ? null : u.past?.[0]?.until ?? null);

/** Written in one place, so a copy with example dates can say so. */
export const leaseShown = (u: Unit) => (u.leaseEndsOn ? showDay(u.leaseEndsOn) : t('Not set'));
