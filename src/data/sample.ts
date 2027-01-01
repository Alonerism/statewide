import { addDays, addMonths, today } from '@/lib/dates';
import { READY_MARKS } from '@/lib/marks';
import { olderRepairs } from './sampleHistory';
import { recentRepairs } from './sampleRecent';
import type { Building, Data, Manager, Photo, Policy, Reminder, Repair, Unit } from './types';

const svg = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">${body}</svg>`)}`;

/** Drawings stand in for photos, so the sample never looks like a real apartment. */
const leak = (wet: boolean) =>
  svg(`<path fill="#c9b79c" d="M0 0h400v300H0z"/><path fill="#a8926f" d="M0 240h400v60H0z"/><path fill="#e9edee" d="M90 0h220l-26 62H116z"/><path fill="none" stroke="#8c979c" stroke-width="26" d="M200 56v74q0 42 40 42t40-42v-14h120"/><path fill="#5f6a6f" d="M180 84h40v20h-40z"/>${wet ? '<path fill="#3f8fc4" d="M238 192q-16 26 0 32 16-6 0-32z"/><ellipse cx="238" cy="258" rx="92" ry="17" fill="#3f8fc4"/>' : ''}`);
const heater = svg('<path fill="#dfe3da" d="M0 0h400v300H0z"/><path fill="#a87f55" d="M0 246h400v54H0z"/><rect x="80" y="70" width="240" height="176" rx="8" fill="#f8f8f4"/><path stroke="#8d958f" stroke-width="9" d="M106 104h188M106 128h188M106 152h188M106 176h188M106 200h188"/><circle cx="292" cy="226" r="9" fill="#39413c"/>');

const outlet = (broken: boolean) =>
  svg(`<path fill="#d9dfe6" d="M0 0h400v300H0z"/><rect x="140" y="50" width="120" height="196" rx="14" fill="#fbfbf8"/><g fill="#3d4650"><path d="M178 84h9v30h-9zM213 84h9v30h-9zM178 172h9v30h-9zM213 172h9v30h-9z"/><circle cx="200" cy="128" r="7"/><circle cx="200" cy="216" r="7"/></g>${broken ? '<path fill="#4b3b33" opacity=".75" d="M150 60q50-26 96 8 12 40-14 66-50 22-80-10z"/><path fill="none" stroke="#e8b21c" stroke-width="7" d="m262 60 30-24-6 34 36-12"/>' : ''}`);
const door = (broken: boolean) =>
  svg(`<path fill="#dde1d6" d="M0 0h400v300H0z"/><path fill="#a08a6c" d="M0 262h400v38H0z"/><path fill="#6b7177" d="M118 24h164v238H118z"/><path fill="#8f5f3c" d="M128 34h144v228H128z"${broken ? ' transform="rotate(5 128 262)"' : ''}/><circle cx="${broken ? 262 : 252}" cy="156" r="8" fill="#e3c25a"/>`);
const appliance = (broken: boolean) =>
  svg(`<path fill="#e3e0d8" d="M0 0h400v300H0z"/><path fill="#9c8f7c" d="M0 258h400v42H0z"/><rect x="124" y="22" width="152" height="238" rx="10" fill="#f7f8f8"/><path stroke="#a9b1b6" stroke-width="5" d="M124 104h152"/><path stroke="#7a848a" stroke-width="8" d="M144 58v32M144 120v50"/>${broken ? '<ellipse cx="250" cy="272" rx="88" ry="13" fill="#3f8fc4"/>' : ''}`);
const drawings = { leak, outlet, door, appliance, heater: () => heater };
const receipt = (item: string, cost: number) =>
  svg(`<path fill="#7d8791" d="M0 0h400v300H0z"/><path fill="#fff" d="M110 18h180v264l-15-9-15 9-15-9-15 9-15-9-15 9-15-9-15 9-15-9-15 9-15-9-15 9z"/><g font-family="monospace" fill="#2c3338" text-anchor="middle"><text x="200" y="52" font-size="17">SAMPLE STORE</text><text x="200" y="104" font-size="13">${item}</text><text x="200" y="196" font-size="24">$${cost.toFixed(2)}</text><text x="200" y="226" font-size="11">Made up, not real</text></g><path stroke="#b8c2cc" stroke-dasharray="6 5" d="M126 70h148M126 160h148"/>`);

const paper = svg('<path fill="#fff" d="M0 0h400v300H0z"/><path stroke="#b8c2cc" stroke-width="8" d="M40 100h320M40 130h320M40 160h320M40 190h220"/><text x="40" y="62" font-family="sans-serif" font-size="26" fill="#334">Sample policy, not real</text>');

const AGENTS: Record<string, string> = {
  'Harbor Mutual': 'Karen Whitlow, 555-0188',
  'Keystone Casualty': 'Karen Whitlow, 555-0188',
  'Tremor Specialty': 'Luis Prado, 555-0142',
  'Pacific Crest': 'Joan Mercer, 555-0167',
};

/** Made-up buildings, people and policies. Dates follow today, so the alerts always look real. */
export function sampleData(): Data {
  const now = today();
  const ago = (days: number) => addDays(now, -days);

  const buildings: Building[] = [
    { id: 'b1', code: '670', name: 'Alder Court', address: '670 Alder St', notes: 'Main water shutoff is in the garage, left of the ramp.', color: 0 },
    { id: 'b2', code: '671', name: 'The Marlow', address: '1420 Marlow Ave', notes: 'Roof hatch key is in the office lockbox.', color: 1 },
    { id: 'b3', code: '672', name: 'Juniper House', address: '88 Juniper Rd', notes: '', color: 2 },
    { id: 'b4', code: '673', name: 'Pico Terrace', address: '305 Terrace Pl', notes: 'Elevator company has a 24 hour line on the cab panel.', color: 3 },
  ];

  const managers: Manager[] = [
    { id: 'm1', name: 'Ramon Vega', phone: '555-0171', buildingIds: ['b2', 'b3'] },
    { id: 'm2', name: 'Celia Brandt', phone: '555-0172', buildingIds: ['b1', 'b4'] },
  ];
  // A private preview can show the real first name without it being in this public code.
  const dispatchers = [{ id: 's1', name: (import.meta as { env?: Record<string, string> }).env?.VITE_DISPATCHER_NAME || 'Theo Marsh', phone: '555-0180' }];
  const workers = [
    { id: 'w1', name: 'Manny', phone: '555-0191', email: '' },
    { id: 'w2', name: 'Luis', phone: '555-0192', email: 'luis@example.com' },
    { id: 'w3', name: 'Volt Electric', phone: '555-0193', email: 'jobs@example.com' },
    { id: 'w4', name: 'Rapid Rooter', phone: '555-0194', email: '' },
    { id: 'w5', name: 'Valley Mechanical', phone: '555-0195', email: 'service@example.com' },
  ];
  const managerOf = (buildingId: string) => managers.find((m) => m.buildingIds.includes(buildingId))!.name;
  const photo = (id: string, url: string, days: number, after = false): Photo => ({ id, url, on: ago(days), after });

  const names = ['Dana Whitfield', 'Luis Ortega', 'Priya Nair', 'Tom Becker', 'Mina Cho', 'Andre Lewis', 'Sofia Reyes', 'Hal Jensen', 'Ruth Adler', 'Omar Haddad', 'Grace Kim', 'Ben Foster', 'Ines Duarte', 'Carl Nyberg', 'Yara Saleh', 'Paul Medina', 'Joy Okafor', 'Nick Romano', 'Lena Vogel', 'Sam Porter'];
  const layout: Record<string, string[]> = {
    b1: ['1A', '1B', '1C', '2A', '2B', '2C', '3A', '3B', '3C'],
    b2: ['101', '102', '103', '104', '201', '202', '203', '204', '301', '302', '303', '304', '401', '402', '403', '404'],
    b3: ['1A', '1B', '2A', '2B'],
    b4: ['101', '102', '103', '201', '202', '203', '301', '302', '303', '401', '402', '403', '501', '502', '503'],
  };
  const vacant = new Set(['b1-3C', 'b2-303', 'b4-401']);
  let n = 0;
  const units: Unit[] = Object.entries(layout).flatMap(([buildingId, labels]) =>
    labels.map((label) => {
      const id = `${buildingId}-${label}`;
      const i = n++;
      return vacant.has(id)
        ? { id, buildingId, label, tenant: '', phone: '', notes: 'Ready to show.', rent: 1850 + (i % 5) * 120, leaseEndsOn: null }
        : { id, buildingId, label, tenant: names[i % names.length], phone: `555-01${String(i + 10).padStart(2, '0')}`, notes: '', rent: 1700 + (i % 7) * 95, leaseEndsOn: addDays(now, i % 13 === 5 ? 38 : 90 + ((i * 47) % 270)) };
    }),
  );

  const mark = (unitId: string, kindId: string, days: number, reason: string) => {
    const unit = units.find((u) => u.id === unitId)!;
    unit.marks = [...(unit.marks ?? []), { id: `k-${unitId}-${kindId}`, kindId, reason, by: 'Office', on: ago(days), tenant: unit.tenant }];
  };
  mark('b2-204', 'problem', 21, 'Neighbors in 203 and 304 called about loud music three weekends in a row.');
  mark('b2-101', 'late', 9, 'December rent came on the 20th. November was late too.');
  mark('b2-303', 'renovate', 30, 'Floors and kitchen cabinets before anyone moves in.');
  mark('b1-2B', 'watch', 14, 'Third leak under the same sink. Check the pipe in the wall next time.');
  mark('b4-502', 'moving', 6, 'Gave notice for the end of next month.');

  let number = 1000;
  const past = (buildingId: string, unit: string | null, days: number, title: string, workDone: string, cost: number, worker: string): Repair => ({
    id: `r${++number}`, number, buildingId, unitId: unit && `${buildingId}-${unit}`, title, details: '', urgent: false,
    status: 'done', worker, scheduledOn: ago(days), reportedOn: ago(days + 3), doneOn: ago(days), workDone, cost, notes: [], photos: [], reportedBy: managerOf(buildingId), approvedBy: 'Office', sentBack: '',
  });
  const open = (buildingId: string, unit: string | null, days: number, title: string, details: string, more: Partial<Repair> = {}): Repair => ({
    id: `r${++number}`, number, buildingId, unitId: unit && `${buildingId}-${unit}`, title, details, urgent: false,
    status: 'new', worker: '', scheduledOn: null, reportedOn: ago(days), doneOn: null, workDone: '', cost: null, notes: [], photos: [], reportedBy: managerOf(buildingId), approvedBy: '', sentBack: '', ...more,
  });

  const repairs: Repair[] = [
    past('b1', null, 2010, 'Roof resealed', 'Sealed the full roof and replaced flashing on the north side.', 14800, 'Summit Roofing'),
    past('b2', null, 1650, 'Main sewer line replaced', 'Replaced 40 feet of clay pipe from the building to the street.', 22400, 'Rapid Rooter'),
    past('b4', null, 1320, 'Elevator motor replaced', 'New hoist motor, passed inspection the same week.', 31500, 'Vertical Lift Co'),
    past('b1', '2B', 1105, 'Kitchen sink leak', 'Replaced the trap and supply line.', 240, 'Manny'),
    past('b2', '203', 960, 'Heater not working', 'Replaced the igniter.', 310, 'Manny'),
    past('b3', null, 890, 'Exterior painted', 'Full exterior, two coats, trim included.', 11200, 'BrightCoat'),
    past('b1', null, 730, 'Boiler replaced', 'New 200k BTU boiler with a 10 year warranty.', 18900, 'Valley Mechanical'),
    past('b2', '304', 610, 'Refrigerator replaced', 'Old compressor failed. New unit installed.', 890, 'Office'),
    past('b1', '2B', 480, 'Water stain under kitchen sink', 'Tightened the supply line and replaced the washer.', 120, 'Manny'),
    past('b4', '302', 420, 'Bathroom fan', 'Replaced the fan and cleaned the duct.', 185, 'Manny'),
    past('b4', null, 350, 'Garage gate motor', 'Replaced the motor and both remotes.', 2150, 'GateWorks'),
    past('b2', null, 240, 'Roof drain cleared', 'Removed debris from both drains and tested them.', 380, 'Summit Roofing'),
    past('b3', '2A', 190, 'Front door lock', 'Rekeyed the lock. Two new keys given to the tenant.', 95, 'Manny'),
    past('b1', '1A', 120, 'Clogged shower drain', 'Snaked the drain and cleared hair.', 110, 'Manny'),
    past('b2', '102', 64, 'Dishwasher leaking', 'New door gasket.', 145, 'Manny'),
    past('b4', '203', 31, 'Outlet sparks in bedroom', 'Replaced the outlet and checked the circuit.', 220, 'Volt Electric'),
    past('b2', null, 16, 'Lobby lights out', 'Swapped six fixtures to LED.', 540, 'Volt Electric'),
    open('b2', '402', 1, 'No heat', 'Heater does not turn on. A baby lives in the apartment.', { urgent: true, photos: [photo('f1', heater, 1)] }),
    open('b1', '2B', 3, 'Leak under kitchen sink', 'Water on the cabinet floor again.', {
      status: 'scheduled', worker: 'Manny', workerPhone: '555-0191', toldOn: ago(1), scheduledOn: addDays(now, 1),
      photos: [photo('f2', leak(true), 3)],
      notes: [{ id: 'n1', on: ago(2), text: 'Tenant is home after 3 pm.', by: 'Celia Brandt' }],
    }),
    open('b4', '501', 11, 'Balcony door sticks', 'The tenant has to lift the door to close it.'),
    open('b4', null, 6, 'Stairwell lights flicker', 'Floors 2 and 3.', { status: 'scheduled', worker: 'Volt Electric', workerPhone: '555-0193', toldOn: ago(3), scheduledOn: ago(1) }),
    open('b2', '101', 2, 'Replace blinds', 'Two broken slats in the living room.'),
    open('b3', '2B', 8, 'Bathroom sink drips', 'Slow drip from the pipe under the sink.', {
      status: 'review', worker: 'Manny', scheduledOn: ago(1), workDone: 'Replaced the trap. Ran the water for ten minutes, no drip.', cost: 38, hours: 1.5, finishedOn: ago(1), managerSays: 'yes',
      photos: [photo('f3', leak(true), 8), photo('f4', leak(false), 1, true)],
    }),
    open('b2', '204', 5, 'Closet door off its track', 'Bedroom closet, left door.', { status: 'review', worker: 'Luis', workDone: 'New rollers, door hung again.', cost: null, hours: 1, finishedOn: ago(2) }),
    open('b1', '3B', 7, 'Kitchen outlet dead', 'Next to the stove.', { status: 'review', worker: 'Volt Electric', workDone: 'Replaced the outlet and tested the line.', cost: 14, hours: 0.5, finishedOn: ago(3), managerSays: 'yes' }),
    open('b4', '202', 6, 'Shower drain slow', 'Water stands for ten minutes.', { status: 'review', worker: 'Manny', workDone: 'Snaked the drain.', cost: 0, hours: 1, finishedOn: ago(2), managerSays: 'no' }),
    open('b4', '303', 2, 'Kitchen faucet loose', 'It moves when you turn it on.', { status: 'scheduled' }),
    open('b1', '3A', 1, 'Bathroom fan stopped', 'No sound at all when switched on.', { status: 'scheduled' }),
    open('b3', '1B', 4, 'Stove burner will not light', 'Front left burner.', { status: 'scheduled', worker: 'Manny', workerPhone: '555-0191', toldOn: ago(2), scheduledOn: addDays(now, 3) }),
  ];

  // Older work, so the charts have a few years to show.
  repairs.push(...olderRepairs.map((r, i) => ({ ...past(...r), reportedOn: ago(r[2] + 1 + ((i * 7) % 12)) })));

  // This year's work with photos, receipts and times, so the Review page has something to compare.
  repairs.push(...recentRepairs.map((r, i): Repair => {
    const { at: [buildingId, unit], ago: days, took, title, work, cost, hours, worker, picture, back, bought } = r;
    const id = `rec${i}`;
    const draw = drawings[picture ?? 'leak'];
    return {
      ...past(buildingId, unit, days, title, work, cost, worker), id, hours, finishedOn: ago(days), toldOn: ago(days + took), reportedOn: ago(days + took + 1 + (i % 3) + (back ? 8 : 0)),
      earlier: back ? [{ on: ago(days + took + 2), worker, workDone: back.work, cost: back.cost, hours: 1, why: back.why }] : [],
      photos: picture ? [photo(`${id}b`, draw(true), days + took + 1), ...(i % 4 === 3 ? [] : [photo(`${id}a`, draw(false), days, true)])] : [],
      ...(bought && { receipts: [{ ...photo(`${id}r`, receipt(bought, cost), days), receipt: true }] }),
    };
  }));

  const policy = (id: string, buildingId: string, kind: string, company: string, policyNumber: string, endsIn: number, premium: number, more: Partial<Policy> = {}): Policy => {
    const endsOn = addDays(now, endsIn);
    return { id, buildingId, kind, company, policyNumber, contact: AGENTS[company], premium, limit: kind === 'Liability' ? 2_000_000 : premium * 420, deductible: kind === 'Earthquake' ? 50_000 : 5_000, startsOn: addMonths(endsOn, -12), endsOn, renewedById: null, renewalStartedOn: null, closedOn: null, notes: '', files: [], ...more };
  };
  const policies: Policy[] = [
    policy('p1', 'b1', 'Property', 'Harbor Mutual', 'HM-20418', -541, 7650, { renewedById: 'p2' }),
    policy('p2', 'b1', 'Property', 'Harbor Mutual', 'HM-22907', -176, 8120, { renewedById: 'p3', limit: 3_000_000 }),
    policy('p3', 'b1', 'Property', 'Harbor Mutual', 'HM-25533', 189, 8940, {
      insured: 'Example Street Holdings LLC', lender: 'First Example Bank',
      covers: [{ name: 'Building', amount: 3_750_000, covered: true, more: 'Deductible $5,000. Replacement cost' }, { name: 'Lost rent', amount: 420_000, covered: true, more: '12 months' }, { name: 'Water and sewer backup', amount: 25_000, covered: true }, { name: 'Equipment breakdown', amount: null, covered: true }, { name: 'Earthquake', amount: null, covered: false }, { name: 'Flood', amount: null, covered: false }],
      caveats: ['Nothing for theft or vandalism once the building is empty for 60 days.', 'A leak that goes on for 14 days or more is not covered.'],
      files: [{ id: 'pf1', name: 'Sample policy page.svg', url: paper, on: ago(176) }],
    }),
    policy('p4', 'b1', 'Liability', 'Keystone Casualty', 'KC-7741', 23, 3150, { covers: [{ name: 'Each accident', amount: 2_000_000, covered: true }, { name: 'All accidents in a year', amount: 4_000_000, covered: true }, { name: 'Medical costs', amount: 5_000, covered: true }], renewalStartedOn: ago(5), notes: 'Agent is asking two companies for prices.' }),
    policy('p5', 'b2', 'Property', 'Harbor Mutual', 'HM-25871', 142, 15300),
    policy('p6', 'b2', 'Earthquake', 'Tremor Specialty', 'TS-0093', -4, 6800),
    policy('p7', 'b4', 'Property', 'Pacific Crest', 'PC-55120', 301, 13750),
    policy('p8', 'b4', 'Liability', 'Keystone Casualty', 'KC-8102', 51, 4400),
    policy('p9', 'b4', 'Flood', 'Tremor Specialty', 'TS-0051', -210, 2900, { closedOn: ago(230), notes: 'The lender stopped asking for it.' }),
  ];

  const reminder = (id: string, buildingId: string, title: string, dueIn: number, everyMonths: number | null, doneOn: string[] = []): Reminder => ({
    id, buildingId, title, dueOn: addDays(now, dueIn), everyMonths, doneOn, closed: false,
  });
  const reminders: Reminder[] = [
    reminder('d1', 'b4', 'Elevator inspection', 12, 12, [ago(353)]),
    reminder('d2', 'b1', 'Fire extinguisher check', 74, 12, [ago(291)]),
    reminder('d3', 'b2', 'Fire alarm test', 160, 12, [ago(205)]),
    reminder('d4', 'b3', 'Gutter cleaning', 28, 6, [ago(154)]),
  ];

  return { managers, dispatchers, workers, buildings, units, repairs, policies, reminders, markKinds: READY_MARKS };
}
