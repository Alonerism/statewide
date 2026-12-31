import { describe, expect, it } from 'vitest';
import { sampleData } from '@/data/sample';
import type { Repair } from '@/data/types';
import { closedRepairs, NOTHING, readPick, routeOf, viewOf, type Pick } from './closed';

const base = sampleData();
const job = (number: number, doneOn: string | null, more: Partial<Repair>): Repair => ({ ...base.repairs[0], id: `r${number}`, number, title: 'Kitchen sink leak', type: 'water', details: '', workDone: '', worker: 'Ann', earlier: [], buildingId: 'b1', unitId: null, status: doneOn ? 'done' : 'new', doneOn, ...more });
const data = { ...base, repairs: [
  job(1, '2026-06-20', {}),
  job(2, '2026-05-01', { worker: 'Bo', earlier: [{ worker: 'Ann' } as NonNullable<Repair['earlier']>[number]] }),
  job(3, '2025-12-01', { worker: 'Bo', buildingId: 'b2' }),
  job(4, null, {}),
] };
const found = (part: Partial<Pick>) => closedRepairs(data, { ...NOTHING, ...part }, '2026-06-30').map((r) => r.number);

describe('closed repairs', () => {
  it('shows every closed one, the newest first', () => expect(found({})).toEqual([1, 2, 3]));
  it('looks back as far as picked', () => {
    expect(found({ months: 1 })).toEqual([1]);
    expect(found({ months: 3 })).toEqual([1, 2]);
    expect(found({ months: 12 })).toEqual([1, 2, 3]);
  });
  it('finds a worker by an earlier try too', () => expect(found({ worker: 'ann' })).toEqual([1, 2]));
  it('puts every limit together', () => {
    expect(found({ worker: 'Bo', building: 'b1' })).toEqual([2]);
    expect(found({ worker: 'Bo', building: 'b1', months: 1 })).toEqual([]);
  });
  it('finds a work order by its number', () => expect(found({ text: '#3 sink' })).toEqual([3]));
});

describe('what is picked, in the address', () => {
  it('comes back the same', () => {
    const pick: Pick = { building: 'b1', worker: 'Bo & Sons, 2%', type: 'water', months: 6, by: 'worker', text: 'sink? #12' };
    const route = routeOf('closed', pick);
    expect(viewOf(route)).toBe('closed');
    expect(readPick(route)).toEqual(pick);
  });
  it('keeps only the building on the other views', () => {
    const pick = { ...NOTHING, building: 'b1', months: 6 };
    expect(viewOf(routeOf('list', pick))).toBe('list');
    expect(readPick(routeOf('calendar', pick))).toEqual({ ...NOTHING, building: 'b1' });
  });
  it('ignores what it does not know', () => expect(readPick('repairs-closed?months=7&by=x&type=y')).toEqual(NOTHING));
});
