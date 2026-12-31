import { describe, expect, it } from 'vitest';
import writeWorkbook from 'write-excel-file/node';
import { compare, doubts, guess, person, readTable, readUnits, type KnownBuilding } from './yardi';

const csv = (text: string) => new TextEncoder().encode(text);
const read = async (text: string, property = '') => {
  const table = await readTable(csv(text));
  const { headingRow, columns } = guess(table);
  return readUnits(table, headingRow, columns, property);
};

// Made up. Nobody has seen a real file from this Yardi yet.
const ROLL = `Rent Roll,,,,,\r
As of 12/31/2026,,,,,\r
Property,Property Name,Unit,Resident,Actual Rent,Lease Expiration\r
670,Alder Court,1A,"Whitfield, Dana","$1,700.00",6/30/2027\r
,,1B,VACANT,,\r
,,2B,"Cho ""Mina""",1890,02/31/2027\r
Total 670,,3 units,,3590,\r
\r
Property,Property Name,Unit,Resident,Actual Rent,Lease Expiration\r
690,New Place,01,Ann Lee,1500,1/1/28\r
690,New Place,01,Bo Lee,,\r
Grand Total,,,,5090,\r
`;

describe('reading a Yardi file', () => {
  it('finds the headings under a title and passes over totals, blanks and repeated headings', async () => {
    const { buildings, warnings } = await read(ROLL);
    expect(buildings).toEqual([
      { code: '670', name: 'Alder Court', address: '', units: [
        { code: '1A', tenant: 'Whitfield, Dana', rent: 1700, leaseEndsOn: '2027-06-30' }, { code: '1B', tenant: '' }, { code: '2B', tenant: 'Cho "Mina"', rent: 1890, badLease: true },
      ] },
      { code: '690', name: 'New Place', address: '', units: [{ code: '01', tenant: 'Ann Lee', rent: 1500, leaseEndsOn: '2028-01-01' }] },
    ]);
    expect(warnings).toEqual(['670, apartment 2B: could not read the date “02/31/2027”.', '690, apartment 01 is there more than once. Used Ann Lee, not Bo Lee.']);
  });
  it('reads Excel numbers and dates the same way', async () => {
    const cell = (value: string | number | Date) => value instanceof Date ? { value, type: Date, format: 'mm/dd/yyyy' } : { value };
    const file = await writeWorkbook([
      ['Prop Code', 'Unit', 'Tenant', 'Rent', 'Lease To'].map(cell), [670, 101, 'Dana', 1700.5, new Date(Date.UTC(2027, 5, 30))].map(cell),
    ] as never).toBuffer();
    const table = await readTable(new Uint8Array(file));
    const { headingRow, columns } = guess(table);
    expect(readUnits(table, headingRow, columns, '').buildings[0].units).toEqual([{ code: '101', tenant: 'Dana', rent: 1700.5, leaseEndsOn: '2027-06-30' }]);
  });
  it('takes one code for a whole file, tabs, and older Windows letters', async () => {
    expect((await read('Unit\tTenant\n1A\tDana', '670')).buildings[0]).toMatchObject({ code: '670', units: [{ code: '1A', tenant: 'Dana' }] });
    expect((await readTable(Uint8Array.from([...csv('Unit,Tenant\n1A,Jos'), 0xe9])))[1][1]).toBe('José');
  });
  it('says what to do with a file it can not read', async () => {
    await expect(readTable(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0]))).rejects.toThrow('save it as .xlsx');
    await expect(readTable(csv('<html><table></table></html>'))).rejects.toThrow('not an Excel or CSV');
    await expect(readTable(csv('PK\x03\x04 broken'))).rejects.toThrow('can not be opened');
    await expect(readTable(csv(''))).rejects.toThrow('no rows');
  });
});

describe('comparing', () => {
  const unit = (label: string, more = {}) => ({ id: `u${label}`, label, yardi_code: null, tenant: 'Old', phone: '555', rent: 1000, lease_ends_on: '2027-01-01', ...more });
  const known = (units: KnownBuilding['units'], more = {}): KnownBuilding[] => [{ id: 'b', code: '0670', yardi_code: null, name: 'Alder', address: 'x', units, ...more }];
  const file = (...units: object[]) => [{ code: '670', name: '', address: '', units: units as never }];
  it('matches by code, whatever the zeros and signs, and remembers the match', () => {
    const r = compare(file({ code: '101', tenant: 'Old' }), known([unit('#0101')]));
    expect([r.changes, r.same]).toEqual([[], 1]);
    expect(r.links).toEqual([{ table: 'buildings', id: 'b', code: '670' }, { table: 'units', id: 'u#0101', code: '101' }]);
  });
  it('keeps matching after the office renames an apartment', () => {
    expect(compare(file({ code: '101' }), known([unit('Penthouse', { yardi_code: '101' })])).same).toBe(1);
  });
  it('drops the old phone and lease when someone new moves in, but reads other blanks as not told', () => {
    const fields = (u: object) => compare(file({ code: '1', ...u }), known([unit('1')])).changes[0]?.shown.fields.map((f) => [f.field, f.to]);
    expect(fields({ tenant: 'New' })).toEqual([['tenant', 'New'], ['phone', ''], ['leaseEndsOn', '']]);
    expect(fields({ tenant: '' })).toEqual([['tenant', ''], ['phone', ''], ['leaseEndsOn', '']]);
    expect(fields({ rent: 1100 })).toEqual([['rent', '1100']]);
    expect(fields({})).toBeUndefined();
  });
  it('knows one name written two ways, and keeps the phone of someone who is still there', () => {
    expect([person('Dana Whitfield', 'WHITFIELD, Dana M.'), person('José Núñez', 'Nunez, Jose'), person('', '')]).toEqual(['same', 'same', 'same']);
    expect([person('Dana Whitfield', 'Whitfield, Dana & Tom'), person('Dana Whitfield', 'Whitfield, Tom'), person('Dana', '')]).toEqual(['related', 'other', 'other']);
    const one = (tenant: string) => compare(file({ code: '1', tenant }), known([unit('1', { tenant: 'Dana Whitfield' })]));
    expect(one('Whitfield, Dana').same).toBe(1);
    expect(one('Whitfield, Dana & Tom').changes[0].shown.fields).toEqual([{ field: 'tenant', from: 'Dana Whitfield', to: 'Whitfield, Dana & Tom' }]);
  });
  it('never empties a date because the new one could not be read', async () => {
    const { buildings } = await read('Prop,Unit,Tenant,Lease To\n670,1,New,02/31/2027');
    expect(compare(buildings, known([unit('1')])).changes[0].shown.fields.map((f) => f.field)).toEqual(['tenant', 'phone']);
  });
  it('adds buildings from a list of properties that has no apartments', async () => {
    const { buildings, warnings } = await read('Property List\nCode,Property Name,Address,Units,Rent\n205,,205 Example St,12,1000\n0610,Maple,610 Example Ave,3,500\nPrinted today\nTotal,,,15,1500'.replace('Code', 'Property'));
    expect(warnings).toEqual([]);
    expect(buildings).toEqual([{ code: '205', name: '', address: '205 Example St', units: [] }, { code: '0610', name: 'Maple', address: '610 Example Ave', units: [] }]);
    const result = compare(buildings, known([unit('1')]).map((b) => ({ ...b, code: '610', yardi_code: null })));
    expect(result.changes.map((c) => c.shown)).toMatchObject([{ kind: 'building', buildingName: '205 Example St', fields: [{ field: 'address', to: '205 Example St' }] }]);
    expect(result.links).toMatchObject([{ table: 'buildings', code: '0610' }]);
  });
  it('takes the name and not the code when a report has both, and passes over section titles', async () => {
    const roll = ['Rent Roll', 'Property,Unit,Resident,Name,Market Rent,Actual Rent,Lease Expiration', ',Current Residents', '205,1,t0001234,"Cho, Mina",2000,1500,06/30/2027', '205,2,VACANT,VACANT,2100,0,', '205,3,t0001240,Lee Park,1900,"1,250.50",', ',Future Residents/Applicants', '205,2,t0001300,Al New,2100,2100,', 'Total 205,,,,6000,2750.50'];
    const { buildings, warnings } = await read(roll.join('\n'));
    expect(buildings[0].units).toEqual([{ code: '1', tenant: 'Cho, Mina', rent: 1500, leaseEndsOn: '2027-06-30' }, { code: '2', tenant: '' }, { code: '3', tenant: 'Lee Park', rent: 1250.5 }]);
    expect(warnings).toEqual(['1 future tenant was left out, because they have not moved in yet.']);
    expect(compare(buildings, [])).toMatchObject({ changes: [{ shown: { fields: [{ field: 'apartments', to: '1, 2, 3. 1 vacant, $2,751 in rent a month.' }] } }] });
  });
  it('reads the way this Yardi prints a rent roll: headings on two lines, buildings on rows of their own, sums at the end', async () => {
    const roll = ['Rent Roll', 'As of Date: 12/30/2026', 'Select By: Move In Date', ',Unit,,,,Potential,Actual,,,Move,Move', 'Unit,Type,Code,Name,Sqft,Rent,Rent,Rent/Sqft,Deposit,In,Out', '',
      '900,"1 Example Ave.,"', '', '01,1+1bd,abc,"Mina Cho, Al Cho",0.0,"1,522.00","1,500.00",0.00,273.00,08/18/00,', '02,1+1bd,,VACANT,0.0,"2,400.00",,0.00,0.00,,', '',
      '901,2 Example St', '1.5,retail,def,Lee Park,0.0,900.00,900.00,0.00,0.00,01/01/01,', '',
      '3,,,Total,0.0,"4,822.00","2,400.00",0.00,273.00,,', '2,,,Total Occupied,0.0,"2,422.00","2,400.00",1.00', '66.6,,,% Occupied,91.27,97.24,97.24', '1,,,Total Vacant,0.0,"2,400.00",,1.00', '33.3,,,% Vacant,8.73,2.76'];
    const table = await readTable(csv(roll.join('\r\n')));
    const { headingRow, columns } = guess(table);
    expect(columns).toEqual({ unit: 0, tenant: 3, rent: 6 });
    expect(readUnits(table, headingRow, columns, '')).toEqual({ warnings: [], buildings: [
      { code: '900', name: '', address: '1 Example Ave.', units: [{ code: '01', tenant: 'Mina Cho, Al Cho', rent: 1500 }, { code: '02', tenant: '' }] },
      { code: '901', name: '', address: '2 Example St', units: [{ code: '1.5', tenant: 'Lee Park', rent: 900 }] },
    ] });
  });
  it('lists what the file has not got, with nothing to approve', () => {
    const r = compare(file({ code: '1' }), known([unit('1'), unit('2')]));
    expect(r.changes.map((c) => [c.shown.kind, c.shown.label, c.step])).toEqual([['missing', '2', null]]);
  });
});

describe('saving without a person', () => {
  const units = Array.from({ length: 40 }, (_, i) => ({ id: `u${i}`, label: `${i + 1}`, yardi_code: null, tenant: 'Old', phone: '', rent: 1000, lease_ends_on: null }));
  const known: KnownBuilding[] = [{ id: 'b', code: '670', yardi_code: null, name: 'Alder', address: '', units }];
  const doubt = (edit: (u: { code: string; tenant: string }, i: number) => object | null, warnings = 0) =>
    doubts(compare([{ code: '670', name: '', address: '', units: units.map((u, i) => edit({ code: u.label, tenant: 'Old' }, i)).filter((u) => u !== null) as never }], known), warnings);
  it('lets ordinary changes through and stops at anything odd', () => {
    expect(doubt((u, i) => (i < 4 ? { ...u, tenant: 'New' } : u))).toBe('');
    expect(doubt((u, i) => (i < 4 ? null : u))).toBe('');
    expect(doubt((u, i) => (i < 5 ? null : u))).toBe('5 apartments are missing from it.');
    expect(doubt((u, i) => (i < 5 ? { ...u, tenant: '' } : u))).toBe('5 apartments would become vacant at once.');
    expect(doubt((u) => ({ ...u, tenant: 'New' }))).toContain('40 of 40');
    expect(doubt((u, i) => (i ? u : { ...u, code: '999' }))).toContain('an apartment that StateWide does not know');
    expect(doubt((u) => u, 5)).toContain('could not be read');
    const phones = compare([{ code: '670', name: '', address: '', units: units.map((u, i) => ({ code: u.label, tenant: i < 5 ? 'New' : 'Old' })) }], [{ ...known[0], units: units.map((u) => ({ ...u, phone: '555' })) }]);
    expect(doubts(phones, 0)).toBe('5 phone numbers would be emptied at once.');
    expect(doubts(compare([], known), 0)).toContain('No apartments');
  });
});
