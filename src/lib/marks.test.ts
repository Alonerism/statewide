import { describe, expect, it } from 'vitest';
import { sampleData } from '@/data/sample';
import { freeColor, kindsUsed, marksOf, paint, READY_MARKS } from './marks';

describe('marks', () => {
  const data = sampleData();
  it('names only the kinds that are in use, in the order of the list', () => {
    expect(kindsUsed(data, data.units.filter((u) => u.buildingId === 'b2')).map((k) => k.id)).toEqual(['problem', 'late', 'renovate']);
  });
  it('knows the ready marks for data that was saved before there were any', () => {
    const unit = { ...data.units[0], marks: [{ id: 'x', kindId: 'late', reason: 'r', by: '', on: '2026-12-31', tenant: '' }] };
    expect(marksOf({ ...data, markKinds: undefined }, unit).map((m) => m.kind.name)).toEqual(['Late on rent']);
  });
  it('splits the paint between several marks', () => {
    expect(paint([])).toBeUndefined();
    expect(paint(READY_MARKS.slice(0, 2))!['--mark']).toContain('50% 100%');
  });
  it('offers a color that no kind has yet', () => expect(freeColor(READY_MARKS)).toBe(5));
});
