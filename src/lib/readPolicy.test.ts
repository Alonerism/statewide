import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sampleData } from '@/data/sample';
import type { Building } from '@/data/types';
import { isScan, type Paper } from './paper';
import { readPdf } from './pdf';
import { caveatsIn } from './caveats';
import { COVER_MEANING } from './coverWords';
import { COVER_NAMES, datesIn, passages, readPolicy, type PolicyReading } from './readPolicy';

/** Made-up papers, laid out like the ones that insurance companies send. */
const paper = (name: string) => readPdf(new Uint8Array(readFileSync(`src/lib/papers/${name}.pdf`)));
const read = async (name: string) => readPolicy(await paper(name), sampleData());
const values = (r: PolicyReading) => Object.fromEntries(Object.entries(r.found).map(([k, f]) => [k, f.value]));
/** Two spaces or more stand for a wide gap. */
const typed = (text: string): Paper => text.trim().split('\n').map((l) => {
  const cells = [...l.matchAll(/\S+(?: \S+)*/g)].map((m) => ({ text: m[0], x: m.index * 6, end: (m.index + m[0].length) * 6 }));
  return { page: 1, cells };
}).filter((l) => l.cells.length);
const readTyped = (text: string, buildings: Building[] = []) => values(readPolicy(typed(text), { buildings, policies: [] }));

describe('reading a policy', () => {
  it('fills in everything from a declarations page', async () => {
    const r = await read('property');
    expect(values(r)).toEqual({
      kind: 'Property', buildingId: 'b1', company: 'Harbor Mutual', policyNumber: 'HM-26118-02', contact: 'Karen Whitlow, (818) 555-0188', startsOn: '2027-07-08', endsOn: '2028-07-08',
      premium: '9520', limit: '4200000', deductible: '10000', insured: 'Example Street Holdings LLC', lender: 'First Example Bank, N.A.',
    });
    expect(r.found.premium).toMatchObject({ page: 1, quote: 'TOTAL ANNUAL PREMIUM  $9,520.00' });
    expect(r.covers.map((c) => [c.name, c.covered ? c.amount ?? 'included' : 'no'])).toEqual([
      ['Building', 4_200_000], ['Contents', 50_000], ['Lost rent', 620_000], ['Building code upgrades', 420_000],
      ['Equipment breakdown', 'included'], ['Water and sewer backup', 25_000], ['Earthquake', 'no'], ['Flood', 'no'],
    ]);
  });
  it('keeps what stands beside an amount, when a heading says what it is', async () => {
    const { covers } = await read('property');
    expect(covers.filter((c) => c.more).map((c) => [c.name, c.more])).toEqual([
      ['Building', 'Deductible $10,000. Replacement cost'], ['Contents', 'Deductible $10,000. Actual cash value'], ['Lost rent', 'Deductible 72 hours. 12 months'], ['Water and sewer backup', 'Deductible $2,500'],
    ]);
  });
  it('offers whole sentences of the fine print, and nothing from a page without any', async () => {
    expect(caveatsIn(await paper('property'))).toEqual([
      { page: 2, text: 'Vacancy: If the building is vacant for more than 60 days before a loss, we pay 15 percent less, and nothing for vandalism, theft or sprinkler leakage.' },
      { page: 2, text: 'We do not pay for water damage caused by a leak that goes on for 14 days or more.' },
      { page: 2, text: 'You must give us prompt notice of a loss.' },
    ]);
    expect(caveatsIn(await paper('certificate'))).toEqual([]);
  });
  it('explains everything it can name', () => expect(Object.keys(COVER_MEANING).sort()).toEqual([...COVER_NAMES].sort()));
  it('reads a certificate, where the headings stand above the answers', async () => {
    const r = await read('certificate');
    expect(values(r)).toEqual({
      kind: 'Liability', buildingId: 'b2', company: 'Keystone Casualty', policyNumber: 'KC-8840-27', contact: 'Prado Insurance Agency Inc, (213) 555-0142',
      startsOn: '2027-01-12', endsOn: '2028-01-12', limit: '1000000', insured: 'Example Street Holdings LLC',
    });
    expect(r.covers).toContainEqual({ name: 'All accidents in a year', amount: 2_000_000, covered: true });
  });
  it('reads what was typed into the boxes of a form', async () => {
    expect(values(await read('form'))).toEqual({
      kind: 'Property', buildingId: 'b4', company: 'Pacific Crest', policyNumber: 'PCB 5512077 03', contact: 'Mercer Brokers Agency', startsOn: '2027-03-01', endsOn: '2028-03-01',
      limit: '6150000', deductible: '25000', insured: 'Example Street Holdings LLC',
    });
  });
  it('reads capitals, dates in words and a policy for property and liability', async () => {
    const r = await read('package');
    expect(values(r)).toEqual({
      kind: 'Property and liability', buildingId: 'b1', company: 'Tremor Specialty', policyNumber: 'BOP 7741920', contact: 'Joan Mercer, 818-555-0167', startsOn: '2026-12-01', endsOn: '2027-12-01',
      premium: '14882.5', limit: '3750000', deductible: '5000', insured: 'Example Street Holdings LLC',
    });
    expect(r.covers).toContainEqual({ name: 'Each accident', amount: 1_000_000, covered: true });
  });
  it('leaves a field empty when there are two answers, and says why', async () => {
    const r = await read('two-buildings');
    expect([r.found.buildingId, r.found.limit, r.found.premium, r.covers]).toEqual([undefined, undefined, undefined, []]);
    expect(r.why).toEqual({
      buildingId: 'The document has more than one: 670 · Alder Court, 671 · The Marlow.', limit: 'The document has more than one: $2,000,000, $5,000,000.', premium: 'The document says $8,000, but not for one year.',
    });
    expect((await read('earthquake')).why).toEqual({ deductible: 'The document gives a percentage: 15%.' });
  });
  it('knows a scan and a locked paper', async () => {
    expect(isScan(await paper('scan'))).toBe(true);
    expect(isScan(await paper('earthquake'))).toBe(false);
    await expect(paper('locked')).rejects.toMatchObject({ problem: 'locked' });
    await expect(readPdf(new TextEncoder().encode('not a pdf'))).rejects.toMatchObject({ problem: 'broken' });
  });
  it('copes with other layouts', () => {
    expect(readTyped(`
      EXAMPLE FIRE AND CASUALTY COMPANY
      APARTMENT POLICY DECLARATIONS        Policy Number   92-B7-K123-4
      Policy Period    Effective Date    Expiration Date
      12 Months        JAN 1 2027        JAN 1 2028
      Named Insured
      SAMPLE OWNER LP
      Section I - Property
      Coverage A - Buildings                $3,000,000
      Coverage B - Business Personal Property    $20,000
      Deductibles - Section I
      Basic Deductible   $5,000
      Policy Premium     $ 11,204.00
      Minimum Premium    $ 500.00
    `)).toMatchObject({ company: 'Example Fire And Casualty Company', policyNumber: '92-B7-K123-4', startsOn: '2027-01-01', endsOn: '2028-01-01', premium: '11204', insured: 'Sample Owner LP' });
    expect(readTyped(`
      Commercial Umbrella Liability Policy
      Insurer: Sample Indemnity Corp        Policy #: UMB0045521
      Coverage period: 3/1/26 through 3/1/27
      Each Occurrence Limit   $5,000,000
      Aggregate Limit         $5,000,000
      Total estimated annual premium: $4,100
    `)).toEqual({ kind: 'Umbrella', company: 'Sample Indemnity Corp', policyNumber: 'UMB0045521', startsOn: '2026-03-01', endsOn: '2027-03-01', limit: '5000000', premium: '4100' });
  });
  it('takes nothing from a letter that only talks about insurance', () => {
    expect(readTyped(`
      Dear customer,
      Your policy number and the effective date can be found on your declarations page.
      Your agent can help you with the deductible. We raised prices by $1,200 last year.
      The premium is due every month. Thank you for your trust.
    `)).toEqual({});
  });
  it('knows a building by any of its street numbers', () => {
    const at = (id: string, address: string): Building => ({ id, code: '', name: address, address, notes: '', color: 0 });
    const own = [at('a', '10568-62 Example Avenue'), at('b', '7404-7408-7414 W.Sample'), at('c', '14753 & 14761 Test St'), at('d', '20446-20456 Range Street'), at('e', '9355 Sample Ave')];
    const found = (place: string) => readTyped(`Property policy\nLocation: ${place}, Los Angeles`, own).buildingId;
    expect(['10562 Example Ave', '7408 West Sample St', '14761 Test Street', '20450 Range St', '9355 Sample', '9356 Sample', '1355 Example'].map(found)).toEqual(['a', 'b', 'c', 'd', 'e', undefined, undefined]);
  });
  it('reads American dates, and no impossible ones', () => {
    expect(datesIn('02/30/2026 1/2/27, March 3rd, 2027 and 2027-04-05')).toEqual(['2027-01-02', '2027-03-03', '2027-04-05']);
  });
  it('finds the lines about what someone asks', async () => {
    const p = await paper('property');
    expect(passages(p, 'Does it cover water damage?')[0]).toMatchObject({ page: 2, text: expect.stringContaining('Water damage: We pay for sudden discharge') });
    // Half a sentence says that it goes on.
    expect(passages(p, 'water damage from a leak')[0].text).toMatch(/…$/);
    expect(passages(p, 'vacant building?').map((x) => x.text).join()).toContain('vacant for more than 60 days');
    expect([passages(p, 'What does it cover?'), passages(p, 'volcano')]).toEqual([[], []]);
  });
});
