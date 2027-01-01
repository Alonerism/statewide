import { describe, expect, it } from 'vitest';
import { sampleData } from '@/data/sample';
import type { Data, Policy, Reminder, Unit } from '@/data/types';
import { addDays, addMonths, daysBetween, today, twelveMonths } from './dates';
import { renewalDraft } from './insurance';
import { addressLine, byName, callLink, codeName, floorOf, floors, frontRows, getAlerts, getHistory, groupChecks, groupUninsured, hasCrown, missingFrom, nextDue, parseUnits, search, unitLight } from './logic';

const NOW = '2026-12-30';
const empty: Data = {
  managers: [], buildings: [{ id: 'b', code: '1', name: 'Test', address: '', notes: '', color: 0 }],
  units: [], repairs: [], policies: [], reminders: [],
};
const policy = (endsOn: string, renewedById: string | null = null): Policy => ({
  id: 'p', buildingId: 'b', kind: 'Property', company: 'Co', policyNumber: '1', contact: '', premium: 1, limit: null, deductible: null,
  startsOn: addMonths(endsOn, -12), endsOn, renewedById, renewalStartedOn: null, closedOn: null, notes: '', files: [],
});
const unit = (label: string): Unit => ({ id: label, buildingId: 'b', label, tenant: '', phone: '', notes: '', rent: null, leaseEndsOn: null });

describe('dates', () => {
  it('counts days across a daylight saving change', () => {
    expect(daysBetween('2026-03-01', '2026-03-31')).toBe(30);
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });
  it('lists twelve months across the new year', () => {
    const months = twelveMonths('2026-12-31');
    expect([months[0], months[1], months[11]]).toEqual(['2026-12-01', '2027-01-01', '2027-11-01']);
    expect(twelveMonths('2026-12-31', 12)[0]).toBe('2027-12-01');
  });
  it('stays at the end of short months', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
  });
});

describe('alerts', () => {
  const levels = (p: Policy) => getAlerts({ ...empty, policies: [p] }, NOW).map((a) => a.level);
  it('warns 60 days before a policy ends, and turns late the day after', () => {
    expect(levels(policy(addDays(NOW, 61)))).toEqual([]);
    expect(levels(policy(addDays(NOW, 60)))).toEqual(['soon']);
    expect(levels(policy(NOW))).toEqual(['soon']);
    expect(levels(policy(addDays(NOW, -1)))).toEqual(['late']);
  });
  it('is quiet once the policy was renewed', () => {
    const next = { ...policy(addDays(NOW, 364)), id: 'next' };
    expect(getAlerts({ ...empty, policies: [policy(addDays(NOW, -1), 'next'), next] }, NOW)).toEqual([]);
  });
  it('flags a building with no insurance', () => {
    expect(getAlerts(empty, NOW).map((a) => a.title)).toEqual(['No insurance on file']);
  });
  it('puts late items first, led by urgent repairs', () => {
    const alerts = getAlerts(sampleData(), today());
    expect(alerts[0].title).toBe('No heat');
    const firstSoon = alerts.findIndex((a) => a.level === 'soon');
    expect(alerts.slice(firstSoon).every((a) => a.level === 'soon')).toBe(true);
  });
});

describe('leases and approvals', () => {
  const lease = (leaseEndsOn: string, tenant = 'T') =>
    getAlerts({ ...empty, policies: [policy('2028-01-01')], units: [{ ...unit('1A'), tenant, leaseEndsOn }] }, NOW).map((a) => a.level);
  it('warns 60 days before a lease ends, not for vacant apartments', () => {
    expect(lease(addDays(NOW, 61))).toEqual([]);
    expect(lease(addDays(NOW, 60))).toEqual(['soon']);
    expect(lease(addDays(NOW, -1))).toEqual(['late']);
    expect(lease(addDays(NOW, 5), '')).toEqual([]);
  });
  it('asks the office to check finished work, even when the visit date passed', () => {
    const own = getAlerts(sampleData(), today()).filter((a) => a.title.includes('Bathroom sink drips'));
    expect(own.map((a) => a.title)).toEqual(['Check and close: Bathroom sink drips']);
  });
});

describe('repairs on the list', () => {
  const list = (change: object) => {
    const d = sampleData();
    return getAlerts({ ...d, repairs: [{ ...d.repairs[0], status: 'new', doneOn: null, scheduledOn: null, reportedOn: today(), ...change }] }, today()).filter((a) => a.id.startsWith('repair-'));
  };
  it('calms down once an urgent repair has a visit', () => {
    expect(list({ urgent: true })[0].level).toBe('late');
    expect(list({ urgent: true, status: 'scheduled', scheduledOn: today() })[0].level).toBe('soon');
  });
  it('brings back rejected work, even when it is new and not urgent', () => {
    expect(list({})).toEqual([]);
    expect(list({ sentBack: 'Still drips' })[0].detail).toContain('send it out again');
  });
  it('does not forget a job that was passed on', () => {
    const old = { status: 'scheduled', worker: '', reportedOn: addDays(today(), -9) };
    expect(list(old)[0].detail).toContain('no worker yet, sent 9 days ago');
    expect(list({ ...old, worker: 'Manny' })).toEqual([]);
    expect(list({ ...old, worker: 'Manny', reportedOn: addDays(today(), -14) })[0].detail).toContain('Manny has it');
  });
  it('puts finished work on one line, and what the manager calls unfixed apart', () => {
    const d = sampleData();
    const review = { ...d.repairs[0], status: 'review' as const, doneOn: null };
    const alerts = getAlerts({ ...empty, buildings: d.buildings, repairs: ['', 'yes', 'no'].map((managerSays, i) => ({ ...review, id: `r${i}`, managerSays: managerSays as 'yes' })) }, today());
    expect(groupChecks(alerts).filter((a) => !a.id.startsWith('uninsured')).map((a) => [a.level, a.title.replace(review.title, 'X')])).toEqual([['late', 'Not fixed: X'], ['soon', '2 finished jobs to check']]);
  });
});

describe('building front', () => {
  it('reads the floor from common labels', () => {
    expect(['2B', '203', '1204', 'Rear', '7'].map(floorOf)).toEqual([2, 2, 12, null, null]);
  });
  it('puts the top floor first', () => {
    expect(floors(['1A', '2B', '2A', '10A'].map(unit))?.map((r) => r.map((u) => u.label))).toEqual([['10A'], ['2A', '2B'], ['1A']]);
  });
  it('keeps every unit when labels have no floor', () => {
    expect(floors(['Rear', '1', '2', 'Front', '3'].map(unit))).toBeNull();
    expect(floors(['10562', '10562.5', '10564'].map(unit))).toBeNull();
    expect(floors(Array.from({ length: 45 }, (_, i) => unit(String(4601 + i))))).toBeNull();
    expect(frontRows(['2', '10', '1'].map(unit)).flat().map((u) => u.label)).toEqual(['1', '2', '10']);
    // Two floors of 40: each keeps its numbers together, and the upper floor is on top.
    const long = frontRows(Array.from({ length: 80 }, (_, i) => unit(String((i < 40 ? 101 : 161) + i))));
    expect(long.map((r) => r.length)).toEqual([14, 14, 12, 14, 14, 12]);
    expect(long[0][0].label).toBe('201');
    expect(floors([])).toBeNull();
  });
  it('draws a small top floor as a block on the roof, without mixing floors', () => {
    const rows = frontRows([...Array.from({ length: 13 }, (_, i) => unit(String(101 + i))), ...['201', '202', '203', '204'].map(unit)]);
    expect(rows.map((r) => r.length)).toEqual([4, 7, 6]);
    expect(rows[0][0].label).toBe('201');
    expect(hasCrown(rows)).toBe(true);
    expect(hasCrown(frontRows(['101', '102', '201', '202'].map(unit)))).toBe(false);
  });
  it('gives odd labels their own row and keeps the floors', () => {
    expect(floors(['PH1', '101', '102', '201'].map(unit))?.map((r) => r.map((u) => u.label))).toEqual([['PH1'], ['201'], ['101', '102']]);
  });
  it('lights a window by its open repairs only', () => {
    const d = sampleData();
    expect(unitLight(d, 'b2-402')).toBe('urgent');
    expect(unitLight(d, 'b1-2B')).toBe('open');
    expect(unitLight(d, 'b1-1A')).toBe('off');
  });
});

describe('a building without a name', () => {
  it('shows its address once', () => {
    const b = sampleData().buildings[0];
    expect(addressLine(b)).toBe(b.address);
    expect(addressLine({ ...b, name: b.address })).toBe('');
  });
});

describe('typing apartments', () => {
  it('reads ranges, words and mixed case', () => {
    expect(parseUnits('1-4')).toEqual(['1', '2', '3', '4']);
    expect(parseUnits('101 - 103, 1A-1C')).toEqual(['101', '102', '103', '1A', '1B', '1C']);
    expect(parseUnits('1a 1A 2B Apt 3 #4, unit 5')).toEqual(['1A', '2B', '3', '4', '5']);
    expect(parseUnits('01, Store 2, 13937/1, 10562.5')).toEqual(['01', 'Store 2', '13937/1', '10562.5']);
    expect(parseUnits('13937-2, unit 7, 1a, 8', ['13937-2', 'Unit 7', '1a'])).toEqual(['13937-2', 'Unit 7', '1a', '8']);
    expect(parseUnits('Rear, PH1')).toEqual(['Rear', 'PH1']);
  });
});

describe('history', () => {
  it('shows one apartment only its own repairs', () => {
    const h = getHistory(sampleData(), 'b1', 'b1-2B');
    expect(h).toHaveLength(8);
    expect(h.every((i) => i.unitId === 'b1-2B')).toBe(true);
  });
  it('includes insurance and whole-building work, newest first', () => {
    const h = getHistory(sampleData(), 'b1');
    expect(new Set(h.map((i) => i.kind))).toEqual(new Set(['repair', 'insurance', 'date']));
    expect([...h].sort((a, b) => b.on.localeCompare(a.on)).map((i) => i.on)).toEqual(h.map((i) => i.on));
  });
});

describe('renewing', () => {
  it('starts where the old policy ended, for the same term', () => {
    const d = renewalDraft(policy('2027-01-22'));
    expect([d.startsOn, d.endsOn]).toEqual(['2027-01-22', '2028-01-22']);
  });
  it('moves a repeating date to the next one in the future', () => {
    const r: Reminder = { id: 'r', buildingId: 'b', title: 'x', dueOn: '2024-06-01', everyMonths: 12, doneOn: [], closed: false };
    expect(nextDue(r, NOW)).toBe('2027-06-01');
    expect(nextDue({ ...r, everyMonths: null }, NOW)).toBeNull();
  });
});

describe('search', () => {
  it('finds an apartment by building and label, and by tenant', () => {
    const d = sampleData();
    expect(search(d, 'marlow 402')[0].href).toBe('unit-b2-402');
    expect(search(d, 'dana').some((h) => h.href.startsWith('unit-'))).toBe(true);
    expect(search(d, '5550110')[0].detail).toContain('555-0110');
    expect(search(d, '  ')).toEqual([]);
  });
  it('finds repairs by worker and by number, and managers by name', () => {
    const d = sampleData();
    const r = d.repairs.find((x) => x.status === 'done' && x.worker)!;
    expect(search(d, `#${r.number}`)[0].href).toBe(`repair-${r.id}`);
    expect(search(d, r.worker)[0].detail).toContain(r.worker);
    expect(search(d, d.managers[0].name)[0].detail).toContain('Manager');
  });
});

describe('buildings without insurance', () => {
  const uninsured = (n: number) => getAlerts({ ...empty, buildings: Array.from({ length: n }, (_, i) => ({ ...empty.buildings[0], id: `b${i}`, name: `${i} Main St` })) }, NOW);
  it('become one line from three on', () => {
    expect(groupUninsured(uninsured(2))).toHaveLength(2);
    expect(groupUninsured(uninsured(3)).map((a) => [a.title, a.href])).toEqual([['3 buildings have no insurance on file', 'insurance']]);
  });
});

describe('a finished job', () => {
  it('says what the report lacks, and does not count photos from a failed try', () => {
    const job = sampleData().repairs.find((r) => r.status === 'review' && r.photos.some((p) => p.after))!;
    expect(missingFrom(job)).toEqual([]);
    expect(missingFrom({ ...job, cost: 0, hours: null })).toEqual(['hours']);
    expect(missingFrom({ ...job, cost: null, photos: [] })).toEqual(['material cost']);
  });
});

describe('call links', () => {
  it('dial only the number, whatever was typed behind it', () => {
    expect(callLink('(818) 555-0114 (work)')).toBe('tel:8185550114');
    expect(callLink('+1 818 555 0114')).toBe('tel:+18185550114');
  });
});

describe('building codes', () => {
  const b = (code: string, name: string) => ({ id: name, code, name, address: '', notes: '', color: 0 });
  it('shows the code before the name, and never makes one up', () => {
    expect(codeName(b('620', '10 Main St'))).toBe('620 · 10 Main St');
    expect(codeName(b(' ', '10 Main St'))).toBe('10 Main St');
  });
  it('sorts by code, and puts buildings without one last', () => {
    expect([b('', 'A St'), b('620', 'B St'), b('127', 'Z St')].sort(byName).map((x) => x.name)).toEqual(['Z St', 'B St', 'A St']);
  });
});
