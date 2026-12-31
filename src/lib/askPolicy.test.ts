import { afterEach, describe, expect, it } from 'vitest';
import { sampleData } from '@/data/sample';
import type { Policy } from '@/data/types';
import { askPolicy } from './askPolicy';
import { showIn } from './language';

const NOW = '2026-12-31';
const data = sampleData();
const p: Policy = {
  id: 'x', buildingId: 'b1', kind: 'Property', company: 'Harbor Mutual', policyNumber: 'HM-1', contact: 'Karen Whitlow, 555-0188', premium: 9600, limit: 4_000_000, deductible: 5000, startsOn: '2026-07-08', endsOn: '2027-01-23',
  renewedById: null, renewalStartedOn: null, closedOn: null, notes: '', files: [], insured: 'Example LLC', lender: '', covers: [{ name: 'Building', amount: 4_000_000, covered: true }, { name: 'Water and sewer backup', amount: 25_000, covered: true }, { name: 'Flood', amount: null, covered: false }],
};
const last = { ...p, id: 'w', renewedById: 'x', premium: 9000, startsOn: '2025-07-08', endsOn: '2026-07-08' };
const d = { ...data, policies: [p, last, { ...p, id: 'q', kind: 'Earthquake', company: 'Tremor Specialty', endsOn: '2027-08-01', covers: [] }] };
const say = (asked: string, policy = p) => askPolicy(d, policy, asked, NOW);

describe('questions about one policy', () => {
  afterEach(() => showIn('en'));
  it('answers from what is saved', () => {
    expect(say('When does it end?')).toBe('It ends in 23 days, on Jan 23, 2027.');
    expect(say('What does it cost per apartment?')).toMatch(/^\$9,600 a year, about \$800 a month\. That is about \$[\d,]+ a year for each of the \d+ apartments\.$/);
    expect(say('Did it cost more than last year?')).toBe('It costs $600 more than the year before: $9,600 now, $9,000 then.');
    expect(say('Who do I call?')).toBe('Your agent is Karen Whitlow. 555-0188');
    expect(say('What is the deductible?')).toBe('The deductible is $5,000. StateWide pays that much first.');
    expect(say('what does it cover')).toBe('Covered: Building ($4,000,000), Water and sewer backup ($25,000). Not covered: Flood.');
  });
  it('says yes or no only when the details do', () => {
    expect(say('Does it cover flood?')).toBe('No. Flood: not covered by this policy.');
    expect(say('are we covered if the sewer backs up?')).toBe('Yes. Water and sewer backup: up to $25,000.');
    expect(say('Does it cover earthquakes?')).toBe('This policy’s details don’t mention it. The building’s earthquake policy from Tremor Specialty does.');
    expect([say('Does it cover mold?'), say('Is the dog of the neighbor a problem?'), say('Can we paint the hallway?')]).toEqual([null, null, null]);
  });
  it('says when something was never filled in', () => {
    expect(say('Who is the lender?')).toBe('Lender is not filled in for this policy.');
    expect(say('who is the agent', { ...p, contact: '' })).toBe('Agent is not filled in for this policy.');
  });
  it('understands Spanish', () => {
    showIn('es');
    expect([say('¿Cuándo vence?'), say('¿Cubre inundación?')]).toEqual([expect.stringMatching(/^Vence en 23 días/), 'No. Inundación: esta póliza no lo cubre.']);
  });
});
