import { describe, expect, it } from 'vitest';
import type { Data, Repair, Unit } from '@/data/types';
import { compareBuildings, compareUnits, compared } from './compare';
import { addDays } from './dates';
import { PROBLEMS } from './problems';
import { guessType, typeOf } from './repairTypes';
import { firstDay, layLanes, layTicks } from './timeline';

const NOW = '2026-12-30';
let n = 0;
const repair = (buildingId: string, unitId: string | null, daysAgo: number, title: string, cost: number | null, more: Partial<Repair> = {}): Repair => ({
  id: `r${++n}`, number: n, buildingId, unitId, title, details: '', urgent: false, status: 'done', worker: '', scheduledOn: null,
  reportedOn: addDays(NOW, -daysAgo - 4), doneOn: addDays(NOW, -daysAgo), workDone: '', cost, reportedBy: '', sentBack: '', approvedBy: '', photos: [], notes: [], ...more,
});
const unit = (buildingId: string, label: string): Unit => ({ id: `${buildingId}-${label}`, buildingId, label, tenant: '', phone: '', notes: '', rent: null, leaseEndsOn: null });
const building = (id: string) => ({ id, code: id, name: id, address: '', notes: '', color: 0 });
const data = (repairs: Repair[]): Data => ({
  managers: [], policies: [], reminders: [], repairs,
  buildings: [building('a'), building('b'), building('c')],
  units: [unit('a', '1'), unit('a', '2'), unit('b', '1'), unit('b', '2'), unit('b', '3'), unit('b', '4')],
});

describe('repair types', () => {
  it('trusts the type the office chose over the title', () => {
    expect(typeOf({ title: 'Leak under sink', type: 'shell' })).toBe('shell');
    expect(typeOf({ title: 'Leak under sink', type: '' })).toBe('water');
  });
  it('reads the type from the title', () => {
    for (const { type, list } of PROBLEMS) expect(list.map(([en]) => [en, guessType(en)])).toEqual(list.map(([en]) => [en, type]));
    expect(['Fuga de agua', 'Sin calefacción', 'Sin luz', 'Refrigerador', 'Puerta trabada', 'Techo manchado', 'Tubería rota'].map(guessType))
      .toEqual(['water', 'heat', 'power', 'appliance', 'door', 'shell', 'water']);
    expect(['Leak under sink', 'No heat', 'Outlet sparks', 'Dishwasher leaking', 'Garage gate motor', 'Roof drain cleared', 'Elevator motor replaced', 'Bathroom fan'].map(guessType))
      .toEqual(['water', 'heat', 'power', 'appliance', 'door', 'shell', 'other', 'power']);
  });
});

describe('timeline', () => {
  it('covers a year at least, and starts before the first repair', () => {
    expect(firstDay([], NOW)).toBe('2025-12-30');
    expect(firstDay([repair('a', null, 5, 'x', 1)], NOW)).toBe('2025-12-30');
    expect(firstDay([repair('a', null, 2000, 'x', 1)], NOW) < addDays(NOW, -2000)).toBe(true);
  });
  it('gives each type a row and joins repairs that would overlap', () => {
    const lanes = layLanes([repair('a', null, 10, 'Leak', 1), repair('a', null, 12, 'Leak', 1), repair('a', null, 300, 'Leak', 1), repair('a', null, 90, 'No heat', 1)], '2025-12-30', NOW, 600);
    expect(lanes.map((l) => [l.type, l.dots.map((d) => d.repairs.length)])).toEqual([['water', [1, 2]], ['heat', [1]]]);
    expect(lanes[0].count).toBe(3);
  });
  it('never lets a title run into the next one or off the chart', () => {
    const list = Array.from({ length: 14 }, (_, i) => repair('a', null, 20 + i * i * 9, `Leak number ${'x'.repeat(i * 2)}`, 1));
    for (const width of [320, 600, 1000]) {
      let end = 0;
      for (const d of layLanes(list, firstDay(list, NOW), NOW, width)[0].dots) {
        const size = d.label ? Math.min(d.label.room, d.label.text.length * 7.3) : 0;
        const from = d.x - 15 - (d.label?.side === 'left' ? size : 0);
        expect(from).toBeGreaterThanOrEqual(end - 5);
        end = d.x + 15 + (d.label?.side === 'right' ? size : 0);
        expect(end).toBeLessThanOrEqual(width + 1);
      }
    }
  });
  it('marks years on a long chart and months on a short one', () => {
    expect(layTicks('2023-05-01', NOW, 800).map((t) => t.text)).toEqual(['2024', '2025', '2026']);
    expect(layTicks('2025-12-30', NOW, 800)[0].text).toBe('Jan 2026');
  });
});

describe('comparisons', () => {
  const d = data([
    repair('a', 'a-1', 10, 'Leak', 300), repair('a', null, 20, 'Roof', 100), repair('a', 'a-2', 500, 'Leak', 9000),
    repair('b', 'b-1', 10, 'Leak', 400), repair('b', 'b-2', 30, 'No heat', null),
  ]);
  it('sizes buildings by apartments and keeps to the period', () => {
    const c = compareBuildings(d, 'a', 'cost', 12, '', NOW);
    expect([c.mine, c.other, c.average]).toEqual([200, 100, 100]);
    expect(c.noCost).toBe(1);
    expect(c.rows.map((r) => [r.id, r.value])).toEqual([['a', 200], ['b', 100], ['c', null]]);
    expect(compareBuildings(d, 'a', 'count', 12, '', NOW).mine).toBe(10);
    expect(compareBuildings(d, 'a', 'cost', 36, '', NOW).mine).toBe(4700);
  });
  it('compares with one building when it is picked', () => {
    expect(compareBuildings(d, 'a', 'cost', 12, 'c', NOW).other).toBeNull();
    expect(compareBuildings(d, 'a', 'cost', 12, 'b', NOW).other).toBe(100);
  });
  it('leaves whole-building work out of apartments', () => {
    const c = compareUnits(d, 'a-1', 'cost', 12, NOW);
    expect([c.mine, c.other, c.mineRepairs, c.otherRepairs]).toEqual([300, 0, 1, 0]);
  });
  it('counts days only for repairs with two dates', () => {
    const c = compareUnits(data([repair('b', 'b-1', 9, 'Leak', 1), repair('b', 'b-1', 3, 'Leak', 1, { reportedOn: addDays(NOW, -3) })]), 'b-1', 'days', 12, NOW);
    expect([c.mine, c.mineRepairs, c.other]).toEqual([4, 1, null]);
  });
  it('says the difference in words', () => {
    const cost = (mine: number, other: number) => compared(mine, other, 'cost', { name: 'Elm', others: 'Oak', at: 'at' });
    expect([cost(104, 100), cost(150, 100), cost(60, 100), cost(200, 100), cost(5, 0)].map((x) => x.replace('Repairs at Elm cost ', '')))
      .toEqual(['about the same as Oak', '50% more than Oak', '40% less than Oak', '2 times Oak', 'more than Oak']);
    expect(compared(60, 100, 'count', { name: 'Apt 2', others: 'Apt 3', at: 'in' })).toBe('Apt 2 had 40% fewer repairs than Apt 3');
  });
});
