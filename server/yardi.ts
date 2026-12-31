import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import readWorkbook from 'read-excel-file/node';
import type { ImportChange, ImportColumns, ImportField } from '../src/data/types';

/** Reads files exported from Yardi and works out what they would change. Nothing here touches the database. */

export class UnreadableFile extends Error {}

const MAX_UNPACKED = 100 * 1024 * 1024;
const MAX_ROWS = 50_000;
/** Reports start with a title and a date, so the headings can be a few rows down. */
export const TOP = 30;

type Table = string[][];

export async function readTable(content: Uint8Array): Promise<Table> {
  const starts = (...bytes: number[]) => bytes.every((b, i) => content[i] === b);
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new UnreadableFile('This is an old Excel file (.xls). Open it in Excel, save it as .xlsx or CSV, and send that.');
  const table = starts(0x50, 0x4b) ? await readExcel(content) : readCsv(content);
  const rows = table.map((r) => r.map((c) => c.replace(/\s+/g, ' ').trim())).filter((r) => r.some(Boolean));
  if (rows.length < 2) throw new UnreadableFile('There are no rows in this file.');
  if (rows.length > MAX_ROWS) throw new UnreadableFile('This file has too many rows. Send one report at a time.');
  return rows;
}

async function readExcel(content: Uint8Array): Promise<Table> {
  try {
    let size = 0;
    // Adds up what is packed inside without unpacking it.
    unzipSync(content, { filter: (f) => { size += f.originalSize; return false; } });
    if (size > MAX_UNPACKED) throw new UnreadableFile('This file is too large once unpacked.');
    const sheets = await readWorkbook(Buffer.from(content));
    const sheet = sheets.find((s) => s.data.length > 1) ?? sheets[0];
    return (sheet?.data ?? []).map((row) => row.map((c) => (c === null || c === undefined ? '' : c instanceof Date ? c.toISOString().slice(0, 10) : String(c))));
  } catch (e) {
    if (e instanceof UnreadableFile) throw e;
    throw new UnreadableFile('This Excel file can not be opened. Save it again as .xlsx or CSV, without a password.');
  }
}

function readCsv(content: Uint8Array): Table {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(content);
  } catch {
    // What older Windows programs write.
    text = new TextDecoder('windows-1252').decode(content);
  }
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x08]/.test(text.slice(0, 2000)) || /^\s*<(!doctype|html|\?xml)|^\{\\rtf|^%PDF/i.test(text))
    throw new UnreadableFile('This is not an Excel or CSV file. Save the report as .xlsx or CSV.');
  const sample = text.slice(0, 5000);
  const mark = [',', '\t', ';'].map((d) => [d, sample.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: Table = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (ch === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (ch === mark) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

/** The same headings give the same fingerprint, so the columns only have to be picked once for each kind of report. */
export const headingsOf = (row: string[] = []) => createHash('sha256').update(JSON.stringify(row.map((c) => c.toLowerCase()))).digest();

const usual: [ImportField, RegExp][] = [
  ['property', /^(property|prop|building|bldg)[ ._-]*(code|id|#|no\.?|number)?$/i],
  ['building', /^(property|building|prop|bldg)[ _-]*name$/i],
  ['address', /^((property|building|street)[ _-]*)?address( ?1)?$/i],
  ['unit', /^(unit|apt|apartment)[ ._-]*(code|id|#|no\.?|number)?$/i],
  ['tenant', /^(tenant|resident|lessee)([ _-]*name)?$/i],
  // Only when no heading is clearer, because it can also be the building's.
  ['tenant', /^name$/i],
  ['phone', /phone|^tel/i],
  ['rent', /^(actual|current|monthly|unit|lease)?[ _-]*rent$/i],
  ['leaseEndsOn', /^(lease[ _-]*(to|end|ends|expiration|expires|exp\.?)([ _-]*date)?|expiration|lease[ _-]*exp.*)$/i],
];

/** Yardi puts long headings on two lines, such as Actual above Rent. A title above the headings fills only a cell or two. */
const fullHeadings = (table: Table, at: number, row: string[]) => {
  const above = table[at - 1] ?? [];
  return above.filter(Boolean).length < 3 ? row : row.map((c, i) => `${above[i] ?? ''} ${c}`.trim());
};

/** A building's code and address on a row of its own, above its apartments. */
function titleRow(row: string[], columns: ImportColumns): { code: string; address: string } | null {
  if (columns.property !== undefined || columns.unit === undefined || !row[0] || !/\S\s\S/.test(row[1] ?? '') || row[0].length > 30 || row.slice(2).some(Boolean)) return null;
  return { code: row[0], address: row[1].slice(0, 200).replace(/[\s,]+$/, '') };
}

/** True when the first row under the headings names a building. Then nobody has to type its code. */
export const hasTitleRows = (table: Table, headingRow: number, columns: ImportColumns) =>
  (table[headingRow] ?? []).filter(Boolean).length > 3 && !!titleRow(table[headingRow + 1] ?? [], columns);

/** A first try at the headings and columns, for the office to check. */
export function guess(table: Table): { headingRow: number; columns: ImportColumns } {
  let best = { headingRow: 0, columns: {} as ImportColumns };
  table.slice(0, TOP).forEach((own, headingRow) => {
    const row = fullHeadings(table, headingRow, own);
    const columns: ImportColumns = {};
    for (const [field, words] of usual) {
      if (columns[field] !== undefined) continue;
      const at = row.findIndex((c, i) => words.test(c) && !Object.values(columns).includes(i));
      if (at >= 0) columns[field] = at;
    }
    if (Object.keys(columns).length > Object.keys(best.columns).length) best = { headingRow, columns };
  });
  // Some reports have the tenant's code under Tenant or Resident, and the name in a column of its own.
  const { tenant } = best.columns;
  const name = fullHeadings(table, best.headingRow, table[best.headingRow] ?? []).findIndex((c) => /^name$/i.test(c));
  const below = tenant === undefined ? [] : table.slice(best.headingRow + 1).map((r) => r[tenant] ?? '').filter((c) => c && !/vacan/i.test(c));
  if (name >= 0 && !Object.values(best.columns).includes(name) && below.length && below.filter((c) => /^[a-z]{0,3}\d{3,}$/i.test(c)).length > below.length / 2) best.columns.tenant = name;
  return best;
}

export interface FileUnit { code: string; tenant?: string; phone?: string; rent?: number; leaseEndsOn?: string; /** It has a lease date that makes no sense. */ badLease?: true }
export interface FileBuilding { code: string; name: string; address: string; units: FileUnit[] }

/** Excel drops the zeros in front of 0101, and people write #101. All of those mean the same door. */
export const same = (code: string) => code.toLowerCase().replace(/^(apt|unit)\b\.?/, '').replace(/[\s#]/g, '').replace(/^0+(?=.)/, '');

/** 'Whitfield, Dana M.' and 'Dana Whitfield' both give dana and whitfield. */
const namesIn = (name: string) => [...new Set(name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1))].sort();

/** 'same' is one name written two ways. 'related' shares a first and last name, such as when a spouse is added to the lease. */
export function person(a: string, b: string): 'same' | 'related' | 'other' {
  const [x, y] = [namesIn(a), namesIn(b)];
  if (a.toLowerCase() === b.toLowerCase() || (x.length > 0 && x.join(' ') === y.join(' '))) return 'same';
  return x.filter((w) => y.includes(w)).length >= 2 ? 'related' : 'other';
}

function money(text: string): number | null {
  const n = Number(text.replace(/[$,\s]/g, ''));
  return text && Number.isFinite(n) && n >= 0 && n < 1e8 ? Math.round(n * 100) / 100 : null;
}

function day(text: string): string | null {
  const us = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!us && !iso) return null;
  const [y, m, d] = us ? [us[3].length === 2 ? 2000 + Number(us[3]) : Number(us[3]), Number(us[1]), Number(us[2])] : iso!.slice(1).map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}

/** A list of properties has no column with apartments. Then each row is a building. */
function readProperties(table: Table, headingRow: number, columns: ImportColumns) {
  const warnings: string[] = [];
  const buildings = new Map<string, FileBuilding>();
  const headings = JSON.stringify(table[headingRow]);
  table.slice(headingRow + 1).forEach((row, i) => {
    const get = (f: 'property' | 'building' | 'address') => (columns[f] === undefined ? '' : (row[columns[f]!] ?? '').slice(0, 200));
    const code = get('property');
    if (!code || /total/i.test(code) || JSON.stringify(row) === headings) return;
    const [name, address] = [get('building'), get('address')];
    // Titles and footers fill a single cell.
    if ((columns.building !== undefined || columns.address !== undefined) && !name && !address) return;
    if (code.length > 30) return void warnings.push(`Row ${headingRow + i + 2}: “${code}” does not look like a property code.`);
    const before = buildings.get(same(code));
    if (!before) buildings.set(same(code), { code, name, address, units: [] });
    else if ((name && name !== before.name) || (address && address !== before.address)) warnings.push(`${code} is there more than once. Used the first one.`);
  });
  return { buildings: [...buildings.values()], warnings: short(warnings) };
}

const short = (warnings: string[]) => (warnings.length > 50 ? [...warnings.slice(0, 50), `And ${warnings.length - 50} more.`] : warnings);

/** Turns rows into buildings with apartments. Titles, totals and blank lines have no apartment and are passed over. */
export function readUnits(table: Table, headingRow: number, columns: ImportColumns, property: string): { buildings: FileBuilding[]; warnings: string[] } {
  if (columns.unit === undefined) return readProperties(table, headingRow, columns);
  const warnings: string[] = [];
  const buildings = new Map<string, FileBuilding>();
  const found = new Map<string, FileUnit>();
  const headings = JSON.stringify(table[headingRow]);
  const titles = hasTitleRows(table, headingRow, columns);
  let address = '';
  let last = '';
  let future = false;
  let later = 0;
  table.slice(headingRow + 1).forEach((row, i) => {
    // Long reports print the headings again on each page.
    if (JSON.stringify(row) === headings) return;
    const title = titles ? titleRow(row, columns) : null;
    if (title) {
      last = title.code;
      address = title.address;
      future = false;
      return;
    }
    const get = (f: ImportField) => (columns[f] === undefined ? '' : (row[columns[f]!] ?? '').slice(0, 200));
    const code = get('property');
    // Reports often name the property once, and leave it out on the rows below.
    if (code && !/total/i.test(code)) {
      if (same(code) !== same(last)) future = false;
      last = code;
    }
    const unit = get('unit');
    // The sums at the end have a count where the apartment goes, and say what it is where the tenant goes.
    if (!unit || /total/i.test(`${code} ${unit}`) || /^(grand )?total\b|^%/i.test(get('tenant'))) return;
    // Section titles. Someone who has not moved in yet does not fill the apartment.
    if (/\b(residents|tenants|applicants)\b/i.test(unit)) return void (future = /future|applicants/i.test(unit));
    if (future) return void later++;
    const where = columns.property === undefined && !titles ? property : last;
    if (!where) return void warnings.push(`Row with apartment ${unit}: no property code.`);
    if (unit.length > 30 || where.length > 30) return void warnings.push(`Row ${headingRow + i + 2}: “${unit}” does not look like an apartment.`);

    let b = buildings.get(same(where));
    if (!b) buildings.set(same(where), (b = { code: where, name: '', address: '', units: [] }));
    b.name ||= get('building');
    b.address ||= get('address') || address;

    const vacant = /^\W*(vacant|vacancy)\b/i;
    const line: FileUnit = { code: unit };
    if (columns.tenant !== undefined) line.tenant = vacant.test(get('tenant')) ? '' : get('tenant');
    if (get('phone')) line.phone = get('phone');
    if (get('rent')) {
      const n = money(get('rent'));
      if (n === null) warnings.push(`${where}, apartment ${unit}: could not read the rent “${get('rent')}”.`);
      // Nobody pays rent for an empty apartment. That says nothing about what it rents for.
      else if (n > 0 || line.tenant) line.rent = n;
    }
    if (get('leaseEndsOn')) {
      const d = day(get('leaseEndsOn'));
      if (d === null) {
        line.badLease = true;
        warnings.push(`${where}, apartment ${unit}: could not read the date “${get('leaseEndsOn')}”.`);
      } else line.leaseEndsOn = d;
    }

    const id = `${same(where)} ${same(unit)}`;
    const before = found.get(id);
    if (!before) {
      found.set(id, line);
      b.units.push(line);
    } else if (line.tenant && before.tenant && person(line.tenant, before.tenant) === 'other') {
      warnings.push(`${where}, apartment ${unit} is there more than once. Used ${before.tenant}, not ${line.tenant}.`);
    } else {
      // The same tenant again, with something the first row did not have.
      for (const [k, v] of Object.entries(line)) if (before[k as keyof FileUnit] === undefined || before[k as keyof FileUnit] === '') Object.assign(before, { [k]: v });
    }
  });
  if (later) warnings.unshift(`${later} future ${later === 1 ? 'tenant was' : 'tenants were'} left out, because they have not moved in yet.`);
  return { buildings: [...buildings.values()], warnings: short(warnings) };
}

export interface KnownUnit { id: string; label: string; yardi_code: string | null; tenant: string; phone: string; rent: number | null; lease_ends_on: string | null }
export interface KnownBuilding { id: string; code: string; yardi_code: string | null; name: string; address: string; units: KnownUnit[] }

/** What to write when a change is approved. */
export type Step =
  | { do: 'building'; building: FileBuilding }
  | { do: 'unit'; buildingId: string; unit: FileUnit }
  | { do: 'change'; unitId: string; to: Partial<Omit<KnownUnit, 'id' | 'label' | 'yardi_code'>> };

export interface Comparison {
  changes: { shown: ImportChange; step: Step | null }[];
  same: number;
  /** Records that are in both, to remember by their Yardi codes from now on. */
  links: { table: 'buildings' | 'units'; id: string; code: string }[];
}

/** So a wrong column shows before a whole building is saved. */
function sums(units: FileUnit[]): string {
  const parts = [];
  if (units.some((u) => u.tenant !== undefined)) parts.push(`${units.filter((u) => !u.tenant).length} vacant`);
  const rent = units.reduce((s, u) => s + (u.tenant ? u.rent ?? 0 : 0), 0);
  if (rent) parts.push(`$${Math.round(rent).toLocaleString('en-US')} in rent a month`);
  return parts.length ? `. ${parts.join(', ')}.` : '';
}

const words = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v));

export function compare(file: FileBuilding[], known: KnownBuilding[]): Comparison {
  const out: Comparison = { changes: [], same: 0, links: [] };
  const add = (shown: Omit<ImportChange, 'id'>, step: Step | null) => {
    // The id covers every value, so approving it can only ever save what was on the screen.
    const id = createHash('sha256').update(JSON.stringify([shown, step])).digest('hex').slice(0, 24);
    out.changes.push({ shown: { id, ...shown }, step });
  };
  const details = (u: FileUnit) =>
    (['tenant', 'phone', 'rent', 'leaseEndsOn'] as const).filter((f) => u[f] !== undefined && u[f] !== '').map((field) => ({ field, from: '', to: words(u[field]) }));

  const used = new Set<string>();
  for (const fb of file) {
    const free = known.filter((b) => !used.has(b.id));
    const b = free.find((x) => x.yardi_code && same(x.yardi_code) === same(fb.code))
      ?? free.find((x) => !x.yardi_code && x.code && same(x.code) === same(fb.code))
      ?? free.find((x) => !x.yardi_code && fb.name && x.name.toLowerCase() === fb.name.toLowerCase());
    if (!b) {
      const name = fb.name || fb.address || `Property ${fb.code}`;
      add({
        kind: 'building', buildingName: name, label: '',
        fields: [...(fb.address ? [{ field: 'address' as const, from: '', to: fb.address }] : []), ...(fb.units.length ? [{ field: 'apartments' as const, from: '', to: fb.units.map((u) => u.code).join(', ') + sums(fb.units) }] : [])],
      }, { do: 'building', building: { ...fb, name } });
      continue;
    }
    used.add(b.id);
    if (!b.yardi_code) out.links.push({ table: 'buildings', id: b.id, code: fb.code });
    // From a list of properties. It says nothing about apartments, so none are missing.
    if (!fb.units.length) continue;
    const matched = new Set<string>();
    for (const fu of fb.units) {
      const left = b.units.filter((u) => !matched.has(u.id));
      const u = left.find((x) => x.yardi_code && same(x.yardi_code) === same(fu.code)) ?? left.find((x) => !x.yardi_code && same(x.label) === same(fu.code));
      if (!u) {
        add({ kind: 'unit', buildingName: b.name, label: fu.code, fields: details(fu) }, { do: 'unit', buildingId: b.id, unit: fu });
        continue;
      }
      matched.add(u.id);
      if (!u.yardi_code) out.links.push({ table: 'units', id: u.id, code: fu.code });
      const to: Extract<Step, { do: 'change' }>['to'] = {};
      const who = fu.tenant === undefined ? 'same' : person(fu.tenant, u.tenant);
      if (who !== 'same') to.tenant = fu.tenant;
      // The old tenant's phone and lease don't belong to the next one. Other blanks in a file mean "not told", so they change nothing.
      const moved = who === 'other' && u.tenant !== '';
      const phone = fu.phone ?? (moved ? '' : u.phone);
      const lease = fu.leaseEndsOn ?? (moved && !fu.badLease ? null : u.lease_ends_on);
      if (phone !== u.phone) to.phone = phone;
      if (lease !== u.lease_ends_on) to.lease_ends_on = lease;
      if (fu.rent !== undefined && fu.rent !== u.rent) to.rent = fu.rent;
      const shown = ([['tenant', 'tenant'], ['phone', 'phone'], ['rent', 'rent'], ['leaseEndsOn', 'lease_ends_on']] as const)
        .filter(([, k]) => k in to).map(([field, k]) => ({ field, from: words(u[k]), to: words(to[k]) }));
      if (shown.length) add({ kind: 'changed', buildingName: b.name, label: u.label, fields: shown }, { do: 'change', unitId: u.id, to });
      else out.same++;
    }
    for (const u of b.units) if (!matched.has(u.id)) add({ kind: 'missing', buildingName: b.name, label: u.label, fields: [] }, null);
  }
  return out;
}

/** The day a report is about, from the lines above its headings, such as As of Date: 12/30/2026. */
export function asOf(table: Table, headingRow: number): string | null {
  for (const row of table.slice(0, headingRow + 1))
    for (const cell of row) {
      const found = cell.match(/\bas of\b[^\d]{0,12}(\d.*)$/i);
      const on = found && day(found[1]);
      if (on) return on;
    }
  return null;
}

/** Why a file should not be saved without a person looking at it, or empty when it only holds ordinary changes. */
export function doubts(result: Comparison, warnings: number): string {
  const count = (test: (c: ImportChange) => boolean) => result.changes.filter((x) => test(x.shown)).length;
  const changed = count((c) => c.kind === 'changed');
  const missing = count((c) => c.kind === 'missing');
  const emptied = count((c) => c.fields.some((f) => f.field === 'tenant' && f.from !== '' && f.to === ''));
  const phones = count((c) => c.fields.some((f) => f.field === 'phone' && f.to === ''));
  const all = changed + missing + result.same;
  // One or two odd apartments are normal, also in a small building.
  const many = (n: number) => n > Math.max(2, all / 10);
  if (count((c) => c.kind === 'building')) return 'It has a building that StateWide does not know.';
  if (count((c) => c.kind === 'unit')) return 'It has an apartment that StateWide does not know.';
  if (!all) return 'No apartments were found in it.';
  if (many(missing)) return `${missing} apartments are missing from it.`;
  if (many(emptied)) return `${emptied} apartments would become vacant at once.`;
  if (many(phones)) return `${phones} phone numbers would be emptied at once.`;
  if (many(warnings)) return `${warnings} rows could not be read in full.`;
  if (changed > Math.max(5, all / 2)) return `${changed} of ${all} apartments would change at once.`;
  return '';
}
