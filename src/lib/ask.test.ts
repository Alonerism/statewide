import { describe, expect, it } from 'vitest';
import { sampleData } from '@/data/sample';
import { today } from './dates';
import { ask } from './ask';
import { readReview } from './review';
import { findRepairs, findRoute, groupRepairs, hasWord, readFind } from './find';

const data = sampleData();
const now = today();
const find = (text: string) => {
  const a = ask(data, text, now);
  expect(a.left, text).toEqual([]);
  expect(a.go, text).toMatch(/^find-/);
  return readFind(decodeURIComponent(a.go!.slice(5)));
};
const go = (text: string) => {
  const a = ask(data, text, now);
  expect(a.left, text).toEqual([]);
  return a.go;
};

describe('asking for something', () => {
  it('turns a sentence into filters', () => {
    expect(find('Show me leaks at Alder Court this year')).toEqual({ words: 'leaks', buildings: ['b1'], from: `${now.slice(0, 4)}-01-01` });
    expect(find('open repairs at the Marlow')).toEqual({ state: 'open', buildings: ['b2'] });
    expect(find('What did Manny fix in 2024?'.replace('fix', 'do'))).toEqual({ worker: 'Manny', from: '2024-01-01', to: '2024-12-31' });
    expect(find('plumbing in 2B at Alder')).toEqual({ type: 'water', unit: 'b1-2B' });
    expect(find('urgent')).toEqual({ state: 'urgent' });
    expect(find('which building has the most leaks')).toEqual({ by: 'building', words: 'leaks' });
    expect(find('fugas en Alder este año')).toEqual({ words: 'fugas', buildings: ['b1'], from: `${now.slice(0, 4)}-01-01` });
  });
  it('opens the page itself when there is one', () => {
    expect(go('open 2B at Alder')).toBe('unit-b1-2B');
    expect(go('Pico Terrace')).toBe('building-b4');
    expect(go('vacant apartments')).toBe('apartments-vacant');
    expect(go('which policies expire soon?')).toBe('insurance');
    expect(go('insurance for Juniper House')).toBe('building-b3-insurance');
    expect(go('How do I add a policy?')).toBe('insurance');
    expect(ask(data, 'Where does Priya Nair live?', now)).toMatchObject({ left: [], choices: [{ go: 'unit-b1-1C' }, {}, {}] });
  });
  it('opens photos, receipts and comparisons on the Review page', () => {
    const review = (text: string) => Object.fromEntries(Object.entries(readReview(decodeURIComponent(go(text)!))).filter(([k, v]) => v && k !== 'months'));
    expect(review('all before photos in 2025')).toEqual({ tab: 'photos', kind: 'before', from: '2025-01-01', to: '2025-12-31' });
    expect(review('before and after pictures of leaks at Alder 2B')).toEqual({ tab: 'photos', building: 'b1', unit: 'b1-2B', type: 'water' });
    expect(review('receipts from Manny')).toEqual({ tab: 'photos', kind: 'receipt', worker: 'Manny' });
    expect(review('fotos de antes en Alder')).toEqual({ tab: 'photos', kind: 'before', building: 'b1' });
    expect(review('compare workers')).toEqual({ tab: 'workers' });
    expect(review('who is the best worker for plumbing')).toEqual({ tab: 'workers', type: 'water' });
    expect(review('How is Manny doing?')).toEqual({ tab: 'workers', worker: 'Manny' });
    expect(review('compare the buildings')).toEqual({ tab: 'buildings' });
    expect(go('compare Alder Court')).toBe('building-b1-compare');
  });
  it('finds marked apartments', () => {
    expect(go('problematic apartments')).toBe('apartments-marked-problem');
    expect(go('who is late on rent')).toBe('apartments-marked-late');
    expect(go('marked units at Alder')).toBe('building-b1-apartments');
    expect(find('late repairs')).toEqual({ state: 'late' });
  });
  it('is useful without Claude, and says so when it can’t do something', () => {
    expect(ask(data, 'what can you do?', now).say).toContain('I open the page');
    expect(go('repair 1001')).toBe('repair-r1001');
    expect(find('jobs waiting for a worker')).toEqual({ state: 'unassigned' });
    expect(go('total rent')).toBe('apartments');
    expect(go('who manages the Marlow')).toBe('building-b2');
    expect(go('How do I add a building?')).toBe('home');
    expect(go('what’s going on today')).toBe('home');
    expect(ask(data, 'mark 2B at Alder as problematic', now)).toMatchObject({ go: 'unit-b1-2B', say: expect.stringContaining('can’t change') });
    expect(ask(data, 'delete repair 1001', now)).toMatchObject({ go: 'repair-r1001', say: expect.stringContaining('can’t change') });
    expect(ask(data, 'policies ending in march', now).say).toContain('can’t limit it to a date');
    expect(ask(data, 'people', now).found).toBe(false);
    expect(ask(data, 'people', now, true).go).toBe('people');
  });
  it('fills in a new repair without saving it', () => {
    expect(ask(data, 'New urgent repair at Alder 2B: water under the sink', now).draft).toEqual({ buildingId: 'b1', unitId: 'b1-2B', title: 'Water under the sink', details: '', urgent: true });
  });
  it('asks which one when several fit', () => {
    const a = ask(data, 'apartment 203', now);
    expect(a.go).toBeUndefined();
    expect(a.choices?.map((c) => c.go)).toEqual(['unit-b2-203', 'unit-b4-203']);
  });
  it('says what it did not understand', () => {
    expect(ask(data, 'why does Alder always get leaks', now).left).toEqual(['why', 'always']);
    expect(ask(data, 'tell a joke', now)).toMatchObject({ found: false });
    expect(ask(data, 'apartment 99Z at Alder', now)).toMatchObject({ found: false });
  });
});

describe('finding repairs', () => {
  it('knows words that mean the same, only at the start of a word', () => {
    expect(hasWord('Bathroom sink drips', 'leaks')).toBe(true);
    expect(hasWord('Water heater', 'eat')).toBe(false);
    expect(hasWord('Fuga en la cocina', 'leak')).toBe(true);
  });
  it('keeps every filter in the address', () => {
    const f = { buildings: ['b1', 'b2'], worker: 'Smith & Sons', words: 'sink', state: 'closed' as const, from: '2025-01-01', to: '2025-12-31', by: 'worker' as const };
    expect(readFind(decodeURIComponent(findRoute(f).slice(5)))).toEqual(f);
    expect(readFind('state=nonsense&from=soon&type=x')).toEqual({});
  });
  it('groups without losing any', () => {
    const list = findRepairs(data, {}, now);
    expect(list).toHaveLength(data.repairs.length);
    for (const by of ['building', 'unit', 'worker', 'type', 'year'] as const) expect(groupRepairs(data, list, by).flatMap((g) => g.repairs)).toHaveLength(list.length);
  });
});
