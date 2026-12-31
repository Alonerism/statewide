import { describe, expect, it } from 'vitest';
import type { Data, Photo, Repair, Unit } from '@/data/types';
import { addDays } from './dates';
import { photoList, photoPath } from './photoFiles';
import { albumsOf, allShots, atLeast, atLeastOf, jobsOf, pickShots, readReview, reviewAddress, reviewBuildings, reviewUnits, reviewWorkers } from './review';

const NOW = '2026-12-30';
const YEAR = { months: 12, from: '', to: '' };
let n = 0;
const repair = (worker: string, title: string, days: number, more: Partial<Repair> = {}): Repair => ({
  id: `r${++n}`, number: n, buildingId: 'a', unitId: 'a-1', title, details: '', urgent: false, status: 'done', worker, scheduledOn: null,
  reportedOn: addDays(NOW, -40), toldOn: addDays(NOW, -20), finishedOn: addDays(NOW, days - 20), doneOn: addDays(NOW, days - 20), workDone: '', cost: 10, hours: 1,
  reportedBy: '', sentBack: '', approvedBy: '', photos: [], notes: [], ...more,
});
const unit = (buildingId: string, label: string): Unit => ({ id: `${buildingId}-${label}`, buildingId, label, tenant: '', phone: '', notes: '', rent: null, leaseEndsOn: null });
const data = (repairs: Repair[]): Data => ({
  managers: [], policies: [], reminders: [], repairs, workers: [],
  buildings: ['a', 'b'].map((id) => ({ id, code: id, name: `House ${id}`, address: '', notes: '', color: 0 })),
  units: [...Array.from({ length: 10 }, (_, i) => unit('a', String(i + 1))), ...Array.from({ length: 10 }, (_, i) => unit('b', String(i + 1)))],
});
const many = (count: number, make: (i: number) => Repair) => Array.from({ length: count }, (_, i) => make(i));
const photo = (id: string, on: string, after = false): Photo => ({ id, on, after, url: 'data:image/png;base64,AA==' });

describe('the address of the Review page', () => {
  it('comes back as it was picked, also with odd names', () => {
    const pick = { ...readReview('review-photos'), kind: 'receipt' as const, building: 'b1', worker: 'Smith & Sons 100%', months: 3 };
    expect(readReview(decodeURIComponent(reviewAddress(pick)))).toEqual(pick);
    const dates = { ...readReview('review-workers'), from: '2026-06-01', to: '2026-06-30' };
    expect(readReview(decodeURIComponent(reviewAddress(dates)))).toEqual(dates);
  });
  it('ignores what it does not know', () => {
    expect(readReview('review-nothing?kind=x&type=y&months=7&from=June')).toEqual(readReview('review'));
    expect(readReview('review-workers').months).toBe(12);
    expect(readReview('review').tab).toBe('buildings');
  });
});

describe('photos', () => {
  const r = repair('Luis', 'Leak', 1, {
    earlier: [{ on: '2026-12-05', worker: 'Manny', workDone: '', cost: null, hours: null, why: '' }],
    photos: [photo('p1', '2026-12-01'), photo('p2', '2026-12-11', true)], receipts: [photo('p3', '2026-12-10')],
  });
  it('knows the kind and whose job it was then', () => {
    expect(allShots(data([r])).map((s) => [s.photo.id, s.kind, s.worker])).toEqual([['p2', 'after', 'Luis'], ['p3', 'receipt', 'Luis'], ['p1', 'before', 'Manny']]);
  });
  it('picks by worker, place and dates', () => {
    const ids = (more: object) => pickShots(allShots(data([r])), { ...readReview('review-photos'), ...more }, NOW).map((s) => s.photo.id);
    expect(ids({ worker: ' luis ' })).toEqual(['p2', 'p3']);
    expect(ids({ building: 'b' })).toEqual([]);
    expect(ids({ unit: 'whole' })).toEqual([]);
    expect(ids({ from: '2026-12-01', to: '2026-12-10' })).toEqual(['p3', 'p1']);
  });
  it('stand by building in the order of the codes, then by apartment', () => {
    const at = (buildingId: string, label: string | null) => repair('x', 'Leak', 1, { buildingId, unitId: label && `${buildingId}-${label}`, photos: [photo(`${buildingId}${label}`, '2026-12-01')] });
    const shots = allShots(data([at('b', '1'), at('a', '10'), at('a', '2'), at('a', null)]));
    expect(albumsOf(shots, false).map((a) => [a.id, a.shots.length])).toEqual([['a', 3], ['b', 1]]);
    expect(albumsOf(shots.filter((s) => s.building?.id === 'a'), true).map((a) => a.id)).toEqual(['whole', 'a-2', 'a-10']);
  });
  it('gets a file name that any computer takes, and a list without formulas', () => {
    const [shot] = allShots(data([repair('=HYPERLINK()', 'Leak: sink/tub?', 1, { number: 7, photos: [photo('p', '2026-12-01')] })]));
    const path = photoPath(shot, 1, 'image/png');
    expect(path).toBe('a House a/Apt 1/2026-12-01 7 Leak sink tub, before 1.png');
    expect(photoList([{ shot, path }])).toContain(`"'=HYPERLINK()"`);
  });
});

describe('workers', () => {
  const verdicts = (list: Repair[], name: string) => {
    const row = reviewWorkers(data(list), YEAR, '', NOW).rows.find((x) => x.name === name)!;
    return [row.jobs.length, row.cameBack, row.back, row.figures.days.verdict];
  };
  it('counts a failed try for whoever did it', () => {
    const r = repair('Luis', 'Leak', 2, { earlier: [{ on: '2026-12-01', worker: 'Manny', workDone: 'x', cost: 1, hours: 1, why: 'Still wet' }] });
    expect(jobsOf(r).map((j) => [j.worker, j.cameBack])).toEqual([['Manny', true], ['Luis', false]]);
    expect(jobsOf(repair('Luis', 'Leak', 2, { status: 'review', doneOn: null, managerSays: 'no' }))[0].cameBack).toBe(true);
    expect(jobsOf(repair('Luis', 'Leak', 2, { status: 'scheduled', doneOn: null, finishedOn: null }))).toEqual([]);
  });
  it('says who is slower only with enough jobs of the same kind', () => {
    const others = many(8, () => repair('Manny', 'Leak', 2));
    expect(verdicts([...others, ...many(6, () => repair('Luis', 'Leak', 7))], 'Luis')).toEqual([6, 0, 'usual', 'more']);
    expect(verdicts([...others, ...many(4, () => repair('Luis', 'Leak', 7))], 'Luis')[3]).toBe('few');
    // A roofer is not slower than a plumber.
    expect(verdicts([...others, ...many(6, () => repair('Luis', 'Roof patched', 7))], 'Luis')[3]).toBe('few');
  });
  it('says whose work comes back more often', () => {
    const back = (i: number) => (i < 4 ? { earlier: [{ on: '2026-12-01', worker: 'Luis', workDone: '', cost: null, hours: null, why: '' }] } : {});
    expect(verdicts([...many(12, () => repair('Manny', 'Leak', 2)), ...many(6, (i) => repair('Luis', 'Leak', 2, back(i)))], 'Luis')).toEqual([10, 4, 'more', 'usual']);
  });
  it('joins names typed differently, and counts jobs without one', () => {
    const { rows, unnamed } = reviewWorkers(data([repair('manny ', 'Leak', 1), repair('Manny', 'Leak', 2), repair('', 'Leak', 2)]), YEAR, '', NOW);
    expect([rows.length, rows[0].jobs.length, unnamed]).toEqual([1, 2, 1]);
  });
});

describe('buildings and apartments', () => {
  it('marks a building with clearly more of one kind, and never a single repair', () => {
    const list = [...many(9, (i) => repair('x', 'Leak', 1, { unitId: `a-${i + 1}` })), repair('x', 'Leak', 1, { buildingId: 'b', unitId: 'b-1' }), repair('x', 'No heat', 1)];
    const [a, b] = reviewBuildings(data(list), YEAR, NOW);
    expect([a.building.id, a.cells[0].stands, a.cells[0].level]).toEqual(['a', 'more', 3]);
    expect(a.cells[1].level).toBe(0);
    expect(b.cells[0].level).toBe(0);
  });
  it('lists apartments that needed more than one repair', () => {
    const list = [repair('x', 'Leak', 1), repair('x', 'No heat', 1), repair('x', 'Leak', 1, { unitId: 'a-2' })];
    expect(reviewUnits(data(list), YEAR, '', NOW).map((u) => [u.unit.label, u.repairs.length])).toEqual([['1', 2]]);
    expect(reviewUnits(data(list), YEAR, 'water', NOW)).toEqual([]);
  });
});

it('works out chances', () => {
  expect(atLeast(5, 5, 0.5)).toBeCloseTo(1 / 32);
  expect(atLeast(0, 5, 0.5)).toBe(1);
  expect(atLeastOf(1, 1)).toBeCloseTo(1 - Math.exp(-1));
});
