import type { Building, Data, Day, Reminder, Repair, Unit } from '@/data/types';
import { policyAlerts } from './insurance';
import { addMonths, daysBetween, plural, relative, showDay, today } from './dates';

export const REMINDER_WARNING_DAYS = 30;
export const LEASE_WARNING_DAYS = 60;
export const STALE_REPAIR_DAYS = 7;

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
        level: 'soon',
        title: `OK the finished work: ${r.title}`,
        detail: unitName(data, r.unitId),
        buildingId: r.buildingId,
        href: `repair-${r.id}`,
        rank: -500,
      });
      continue;
    }
    const age = daysBetween(r.reportedOn, now);
    const missed = r.scheduledOn !== null && r.scheduledOn < now;
    const stale = r.status === 'new' && age >= STALE_REPAIR_DAYS;
    const sentBack = r.status === 'new' && r.sentBack !== '';
    if (!r.urgent && !missed && !stale && !sentBack) continue;
    const planned = r.scheduledOn !== null && !missed;
    const detail = missed
      ? `visit was ${showDay(r.scheduledOn!, false)}, not closed`
      : r.scheduledOn
        ? `urgent, visit ${relative(r.scheduledOn, now)}`
        : r.status === 'scheduled'
          ? `urgent, ${r.worker} has no visit date`
          : sentBack
            ? 'sent back, needs a new visit'
            : `${r.urgent ? 'urgent, ' : ''}nobody assigned${age > 0 ? ` for ${plural(age, 'day')}` : ''}`;
    alerts.push({
      id: `repair-${r.id}`,
      level: (r.urgent && !planned) || missed || sentBack ? 'late' : 'soon',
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

/** True from 60 days before the lease ends, for as long as the tenant is still listed. */
export const leaseEnding = (u: Unit, now: Day = today()) =>
  u.tenant !== '' && u.leaseEndsOn !== null && daysBetween(now, u.leaseEndsOn) <= LEASE_WARNING_DAYS;

/** Floor for labels such as 2B, 203 or 1204. Null when the label says nothing about a floor. */
export function floorOf(label: string): number | null {
  const m = label.trim().match(/^(\d+)([A-Za-z]*)$/);
  if (!m) return null;
  if (m[2]) return Number(m[1]);
  return m[1].length >= 3 ? Number(m[1].slice(0, -2)) : null;
}

export const byLabel = (a: Unit, b: Unit) =>
  a.label.localeCompare(b.label, 'en', { numeric: true, sensitivity: 'base' });

/** Rows of units from the top floor down, as they'd look on the front of the building. */
export function floors(units: Unit[]): Unit[][] {
  const sorted = [...units].sort(byLabel);
  const odd = sorted.filter((u) => floorOf(u.label) === null);
  if (sorted.length && odd.length < sorted.length / 2) {
    const map = new Map<number, Unit[]>();
    for (const u of sorted) {
      const f = floorOf(u.label);
      if (f !== null) map.set(f, [...(map.get(f) ?? []), u]);
    }
    const rows = [...map.entries()].sort((a, b) => b[0] - a[0]).map(([, row]) => row);
    // Labels such as PH1 or Rear get a row of their own on top.
    return odd.length ? [odd, ...rows] : rows;
  }
  const perRow = Math.min(6, Math.max(2, Math.ceil(Math.sqrt(sorted.length))));
  const rows: Unit[][] = [];
  for (let i = 0; i < sorted.length; i += perRow) rows.push(sorted.slice(i, i + perRow));
  return rows.reverse();
}

/** Reads what people type for a list of apartments: "1A, 1B", "101-108", "Apt 3" or "#4". */
export function parseUnits(text: string): string[] {
  const words = text
    .replace(/\b(apartments?|apts?|units?)\b\.?/gi, ' ')
    .replace(/#/g, ' ')
    .replace(/(\w)\s*[-–]\s*(?=\w)/g, '$1-')
    .split(/[\s,;]+/)
    .filter(Boolean);
  const labels = words.flatMap((word) => {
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
  return labels.filter((l) => !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()));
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
      cost: r.cost,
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

export function search(data: Data, text: string): Hit[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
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
  for (const r of data.repairs) {
    const b = building(r.buildingId);
    if (match(String(r.number), r.title, r.details, r.workDone, r.worker, unitName(data, r.unitId), b.name))
      hits.push({
        id: r.id,
        title: r.title,
        detail: `${b.name}, ${unitName(data, r.unitId)}, ${r.status === 'done' ? 'done' : 'open'}`,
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
  return hits.slice(0, 12);
}

/** Everyone who has done a repair, the ones used most first. */
export function workersOf(data: Data): string[] {
  const uses = new Map<string, number>();
  for (const r of data.repairs) if (r.worker) uses.set(r.worker, (uses.get(r.worker) ?? 0) + 1);
  return [...uses].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}
