import { describe, expect, it } from 'vitest';
import type { Data, Policy } from '@/data/types';
import { addDays } from './dates';
import { agentGroups, changes, closedPolicies, currentPolicies, earlierDraft, earlierPolicies, endMonths, kindColumns, missingKinds, policyAlerts, policyNotices, readAgent, renewalDraft } from './insurance';

const NOW = '2026-12-30';
const policy = (more: Partial<Policy> = {}): Policy => ({
  id: 'p', buildingId: 'b', kind: 'Property', company: 'Co', policyNumber: '', contact: '', premium: 1000, limit: 500_000, deductible: 5000,
  startsOn: '2026-01-22', endsOn: '2027-01-22', renewedById: null, renewalStartedOn: null, closedOn: null, notes: '', files: [], ...more,
});
const data = (...policies: Policy[]): Data => ({
  managers: [], buildings: [{ id: 'b', code: '1', name: 'Test House', address: '1 Test St', notes: '', color: 0 }],
  units: [], repairs: [], reminders: [], policies,
});

describe('renewal emails', () => {
  const at = (days: number, more: Partial<Policy> = {}) => policyNotices(data(policy({ endsOn: addDays(NOW, days), ...more })), NOW);
  const point = (days: number) => at(days).map((n) => n.key.split(':')[2]);
  it('sends at 60, 30 and 7 days, then once it has ended', () => {
    expect([61, 60, 31, 30, 8, 7, 0, -1, -30, -31].map((d) => point(d)[0])).toEqual([undefined, '60', '60', '30', '30', '7', '7', 'ended', 'ended', undefined]);
  });
  it('gives a renewed term its own keys', () => {
    expect(at(60)[0].key).not.toBe(at(59)[0].key);
  });
  it('says what is ending, and leaves out what is not filled in', () => {
    const [n] = at(23);
    expect(n.subject).toBe('Test House: property insurance ends in 23 days');
    expect(n.text).toContain('on Jan 22, 2027.\n\nInsurance company: Co\nYearly cost: $1,000');
    expect(n.text).not.toMatch(/Agent|false/);
  });
  it('stops for policies that were renewed or are no longer needed, not for started renewals', () => {
    expect(at(5, { renewedById: 'x' })).toEqual([]);
    expect(at(5, { closedOn: NOW })).toEqual([]);
    expect(at(5, { renewalStartedOn: NOW })).toHaveLength(1);
  });
});

describe('what a building has', () => {
  it('asks for property and liability, and accepts one policy for both', () => {
    expect(missingKinds(data(policy()), 'b')).toEqual(['Liability']);
    expect(missingKinds(data(policy({ kind: 'Property and liability' })), 'b')).toEqual([]);
  });
  it('counts a building as uninsured once its only policy is closed', () => {
    const d = data(policy({ closedOn: NOW }));
    expect(policyAlerts(d, NOW).map((a) => a.title)).toEqual(['No insurance on file']);
    expect(currentPolicies(d)).toEqual([]);
    expect(closedPolicies(d, 'b')).toHaveLength(1);
  });
});

describe('history', () => {
  it('follows renewals back, newest first, and survives a loop', () => {
    const d = data(policy({ id: 'c' }), policy({ id: 'a', renewedById: 'b2' }), policy({ id: 'b2', renewedById: 'c' }));
    expect(earlierPolicies(d, d.policies[0]).map((p) => p.id)).toEqual(['b2', 'a']);
    const loop = data(policy({ id: 'a', renewedById: 'c' }), policy({ id: 'c', renewedById: 'a' }));
    expect(earlierPolicies(loop, loop.policies[0]).map((p) => p.id)).toEqual(['c']);
  });
  it('drafts the year before and the year after', () => {
    const before = earlierDraft(policy());
    expect([before.startsOn, before.endsOn, before.renewedById]).toEqual(['2025-01-22', '2026-01-22', 'p']);
    const next = renewalDraft(policy({ files: [{ id: 'f', name: 'x', url: '', on: NOW }], renewalStartedOn: NOW }));
    expect([next.startsOn, next.files, next.renewalStartedOn]).toEqual(['2027-01-22', [], null]);
  });
});

describe('what changes on renewal', () => {
  it('marks worse terms and days without cover', () => {
    const list = changes(policy(), { company: 'New', premium: 900, limit: 400_000, deductible: 10_000, startsOn: '2027-01-25' });
    expect(list.map((c) => c.better)).toEqual([false, true, false, false, null]);
    expect(list[0].text).toBe('3 days without cover, from Jan 22, 2027 to Jan 25, 2027');
  });
  it('says nothing when the terms stay the same', () => {
    expect(changes(policy(), renewalDraft(policy()))).toEqual([]);
  });
});

describe('views', () => {
  it('reads the agent from what the office typed', () => {
    expect(readAgent('Karen Whitlow, 555-0188')).toEqual({ name: 'Karen Whitlow', reach: '555-0188' });
    expect(readAgent('Karen (555) 0188')).toEqual({ name: 'Karen', reach: '(555) 0188' });
    expect(readAgent('')).toEqual({ name: '', reach: '' });
  });
  it('groups by agent however it was typed, with nobody last', () => {
    const d = data(policy({ id: 'x' }), policy({ id: 'y', contact: 'Zoe, 1' }), policy({ id: 'z', contact: 'zoe' }), policy({ id: 'old', contact: 'Ann', renewedById: 'x' }));
    expect(agentGroups(d).map((g) => [g.name, g.policies.length, g.buildings.length])).toEqual([['Zoe', 2, 1], ['', 1, 1]]);
  });
  it('adds a column only for kinds that are not already shown', () => {
    expect(kindColumns(data(policy({ kind: 'General liability' }), policy({ id: 'f', kind: 'Flood' })))).toEqual(['Property', 'Liability', 'Flood']);
  });
  it('puts each end date in its month, across the new year', () => {
    const d = data(policy({ endsOn: '2027-01-31' }), policy({ id: 'q', endsOn: '2027-12-01' }));
    const months = endMonths(d, NOW);
    expect([months[0].first, months[1].policies.length, months[11].first]).toEqual(['2026-12-01', 1, '2027-11-01']);
    expect(endMonths(d, NOW, 12)[0].policies.map((p) => p.id)).toEqual(['q']);
  });
});
