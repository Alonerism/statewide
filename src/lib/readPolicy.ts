import type { Building, CoverLine, Data, Day } from '@/data/types';
import { daysBetween, money } from './dates';
import { say, t } from './language';
import { codeName } from './logic';
import { lineText, type Cell, type Line, type Paper } from './paper';

/**
 * Reads a policy with fixed rules: it looks for the words that insurance papers use, such as "Policy number", and takes what
 * stands beside or below them. It never guesses. When a paper gives two different answers, the field stays empty and says why.
 */
export type PolicyField = 'buildingId' | 'kind' | 'company' | 'policyNumber' | 'contact' | 'premium' | 'limit' | 'deductible' | 'startsOn' | 'endsOn' | 'insured' | 'lender';

export interface Found { value: string; page: number; quote: string }
export interface PolicyReading {
  found: Partial<Record<PolicyField, Found>>;
  covers: CoverLine[];
  /** Why a field was left empty although the paper says something about it. */
  why: Partial<Record<PolicyField, string>>;
}

type Hit = Found & { rank: number };
type Taker = (text: string) => string | null;

const cut = (s: string) => (s.length > 90 ? `${s.slice(0, 88).trim()}…` : s);
const hit = (value: string, l: Line, rank: number): Hit => ({ value, page: l.page, quote: cut(lineText(l)), rank });

// What a value looks like

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DATE = new RegExp(`\\b(?:(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4}|\\d{2})|(\\d{4})-(\\d{2})-(\\d{2})|${MONTH} (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})|(\\d{1,2}) ${MONTH},? (\\d{4}))\\b`, 'gi');

/** Every real date in a text, in the American order. */
export function datesIn(text: string): Day[] {
  return [...text.matchAll(DATE)].flatMap((m) => {
    const name = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
    const [y, mo, d] = m[1] ? [m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[1]), Number(m[2])]
      : m[4] ? [Number(m[4]), Number(m[5]), Number(m[6])]
        : m[7] ? [Number(m[9]), name(m[7]), Number(m[8])] : [Number(m[12]), name(m[11]), Number(m[10])];
    const real = new Date(Date.UTC(y, mo - 1, d));
    return real.getUTCMonth() === mo - 1 && real.getUTCDate() === d && y > 1990 && y < 2100 ? [real.toISOString().slice(0, 10)] : [];
  });
}

const AMOUNT = /\$ ?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{2})?(?![\d%])|(?<![\d$/.,-])(\d{1,3}(?:,\d{3})+)(\.\d{2})?(?![\d%,])/;
const amount: Taker = (s) => {
  const m = AMOUNT.exec(s);
  const million = m && /^ ?(million|m)\b/i.test(s.slice(m.index + m[0].length));
  return m ? String(Number(`${(m[1] ?? m[3]).replaceAll(',', '')}${m[2] ?? m[4] ?? ''}`) * (million ? 1_000_000 : 1)) : null;
};
/** An amount at the very start, so a sentence that mentions one later is not taken. */
const amountFirst: Taker = (s) => (/^[\s:.\-–]*(?:usd ?)?(?:\$|\d)/i.test(s) ? amount(s) : null);

/** Letters and digits in groups, such as "BOP 1234567-01". Stops at the next word. */
const policyNumber: Taker = (s) => {
  const got: string[] = [];
  for (const w of s.replace(/^[\s:#.]+/, '').split(' ')) {
    const digits = /\d/.test(w);
    if (datesIn(w).length || !/^[A-Z0-9][A-Z0-9/.-]*$/.test(w) || (!digits && (w.length > 5 || got.some((g) => /\d/.test(g))))) break;
    got.push(w);
  }
  while (got.length && !/\d/.test(got[got.length - 1])) got.pop();
  const all = got.join(' ').replace(/[.-]+$/, '');
  return (all.match(/\d/g)?.length ?? 0) >= 4 && all.length <= 30 ? all : null;
};

const LABEL = /\b(polic(y|ies)|number|insured|producer|agent|agency|broker|address|period|effective|expir\w+|premium|deductible|limits?|coverages?|naic|code|phone|fax|e-?mail|contact|page|date|loan|mortgagee|declarations?|form|location|premises|schedule|type|description|certificate|holder|interest)\b/i;
/** A name. Another heading of the form is not one. */
const name: Taker = (s) => {
  const v = s.replace(/^[\s:.\-–#]+/, '').replace(/\s*\bnaic\b.*$/i, '').replace(/[\s,;:]+$/, '');
  const letters = v.replace(/[^\p{L}]/gu, '').length;
  const heading = LABEL.test(v.replace(/\b(insurance|the) agency\b|\bagency,? (inc|llc)\b|\bagency$/i, ''));
  return letters < 3 || v.length > 80 || /^\d/.test(v) || heading || /^(none|n\/a|see |same as|to be|if any|and |or |is |shown|on file|not )/i.test(v) ? null : v;
};

// Looking around a label

interface Look {
  labels: RegExp[];
  take: Taker;
  /** Text on the same line that means it is about something else. */
  not?: RegExp;
  /** How many lines further down a value may stand, for forms with the heading above it. */
  below?: number;
}

const under = (label: Cell, c: Cell) => c.x < label.end + 30 && c.end > label.x - 12;

/** The labels stand in order: the first kind that gives anything wins. */
function look(paper: Paper, { labels, take, not, below = 0 }: Look): Hit[] {
  const hits: Hit[] = [];
  paper.forEach((l, at) => {
    l.cells.forEach((c, i) => {
      if (not?.test(c.text)) return;
      const rank = labels.findIndex((re) => re.test(c.text));
      if (rank < 0) return;
      const m = labels[rank].exec(c.text)!;
      const after = c.text.slice(m.index + m[0].length).replace(/^ ?(\([^)]*\)|no\.?|#)/i, '');
      const same = take(after);
      if (same !== null) return void hits.push(hit(same, l, rank));
      // A sentence that only mentions the word has nothing beside it.
      if (after.replace(/^[\s:.#-]+/, '').length > 28) return;
      for (const next of l.cells.slice(i + 1, i + 4)) {
        const v = take(next.text);
        if (v !== null) return void hits.push(hit(v, l, rank));
        if (/^[$:.\s]*$/.test(next.text)) continue;
        if (LABEL.test(next.text)) break;
      }
      // Headings often stand so close together that they became one piece. Only the part with this label counts.
      const wide = (c.end - c.x) / c.text.length;
      const label = { ...c, x: c.x + m.index * wide, end: m[0].length + 14 >= c.text.length ? c.end : c.x + (m.index + m[0].length) * wide };
      for (const row of paper.slice(at + 1, at + 1 + below)) {
        if (row.page !== l.page) break;
        const first = (box: Cell) => row.cells.filter((x) => under(box, x)).map((x) => take(x.text)).find((x) => x !== null);
        const v = first(label) ?? first(c);
        if (v !== undefined && v !== null) return void hits.push({ ...hit(v, row, rank), quote: cut(`${m[0]}: ${lineText(row)}`) });
      }
    });
  });
  const best = Math.min(...hits.map((h) => h.rank));
  return hits.filter((h) => h.rank === best);
}

const alike = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]/gu, '');
const different = (hits: Hit[]) => hits.filter((h, i) => hits.findIndex((x) => alike(x.value) === alike(h.value)) === i);

// The kind of insurance

const KINDS: [RegExp, string][] = [
  [/\b(umbrella|excess liability)\b/i, say('Umbrella')], [/\bearthquake\b/i, say('Earthquake')], [/\bflood\b/i, say('Flood')],
  [/\bworkers['’]? ?comp(ensation)?\b/i, say('Workers compensation')],
  [/\b(business ?owners?|bop|commercial package|package policy|property (and|&) (general )?liability|apartment owners?)\b/i, say('Property and liability')],
  [/\b((commercial|general|premises) (general )?liability|liability (policy|declarations|insurance))\b/i, say('Liability')],
  [/\b((commercial|building|residential) property|property (policy|insurance|declarations|coverage)|dwelling (fire|policy|property)|hazard insurance)\b/i, say('Property')],
];
const TITLE = /\b(declarations?|polic(y|ies)|certificate|evidence|coverage part|insurance)\b/i;
const DENIED = /\b(exclu\w*|not (covered|included|provided|insured)|does not|no coverage|rejected|declined|available)\b/i;

function kindOf(paper: Paper): Hit[] {
  // The title says what the paper is. Further down, papers name kinds that they do not cover.
  const front = paper.filter((l) => l.page === paper[0]?.page).slice(0, 45);
  const lines = front.filter((l) => !DENIED.test(lineText(l)) && lineText(l).split(' ').length < 16);
  const named = (l: Line) => KINDS.flatMap(([re, kind]) => (re.test(lineText(l)) ? [hit(kind, l, 0)] : [])).slice(0, 1);
  const titles = lines.filter((l) => TITLE.test(lineText(l))).slice(0, 12).flatMap(named);
  const all = titles.length ? titles : lines.flatMap(named);
  const kinds = new Set(all.map((h) => h.value));
  if (kinds.has('Property and liability') || (kinds.has('Property') && kinds.has('Liability'))) {
    const both = all.find((h) => h.value === 'Property and liability') ?? all[0];
    return kinds.size <= 3 && ![...kinds].some((k) => !k.startsWith('Property') && k !== 'Liability') ? [{ ...both, value: 'Property and liability' }] : different(all);
  }
  return different(all);
}

// What is covered, line by line

const COVERS: [RegExp, string][] = [
  [/^(coverage a\W*)?(\w+ )?(buildings?|dwelling)( \d+)?( coverage| limit)?( \(.*\))?\b/i, say('Building')],
  [/^(business )?personal property|^contents\b/i, say('Contents')],
  [/^(loss of rents?|rental (income|value)|business income|fair rental value|loss of (business )?income)/i, say('Lost rent')],
  [/^ordinance (or|and|&) law|^building ordinance/i, say('Building code upgrades')],
  [/^(equipment|boiler).{0,14}breakdown|^boiler (and|&) machinery/i, say('Equipment breakdown')],
  [/^(water|sewer|drain).{0,14}back.?up|^back.?up of sewer/i, say('Water and sewer backup')],
  [/^liability (and|&) medical expenses( limit)?|^(each|per) occurrence|^(bodily injury|liability)[^$]{0,40}(each|per) occurrence/i, say('Each accident')],
  [/^(general )?aggregate( limit)?\b|^general aggregate/i, say('All accidents in a year')],
  [/^damage to (rented )?premises|^damage to rented|^fire (legal|damage)/i, say('Damage to rented rooms')],
  [/^(medical expenses?|med(ical)? (exp|payments?))/i, say('Medical costs')],
  [/^personal (and|&) adv/i, say('Slander and advertising')],
  [/^products?.{0,4}comp/i, say('Finished work')],
  [/^hired.{0,24}auto|^non.?owned auto/i, say('Rented and borrowed cars')],
  [/^(employee (dishonesty|theft)|crime\b)/i, say('Theft by employees')],
  [/^earthquake/i, say('Earthquake')], [/^flood/i, say('Flood')], [/^(wind|hail|windstorm)/i, say('Wind and hail')], [/^mold|^fungi/i, say('Mold')],
  [/^assault/i, say('Assault')], [/^habitability/i, say('Habitability claims')],
];
export const COVER_NAMES = COVERS.map(([, n]) => n);

/** What stands beside an amount, such as its own deductible. Only under a heading that says what it is. */
function besides(paper: Paper, l: Line, cells: Cell[]): string {
  const above = paper.slice(0, paper.indexOf(l)).filter((x) => x.page === l.page).reverse().slice(0, 20);
  const said = cells.flatMap((c) => {
    const title = above.flatMap((x) => x.cells).find((h) => Math.abs(h.x - c.x) < 24 && /^(deductible|ded\.?|valuation|coinsurance|waiting period)$/i.test(h.text.trim()))?.text.trim() ?? '';
    return !title || c.text.length > 40 ? [] : [/^val/i.test(title) ? c.text : `${/^ded/i.test(title) ? 'Deductible' : title} ${c.text}`];
  });
  return said.join('. ');
}

function coversIn(paper: Paper): CoverLine[] {
  const got = new Map<string, (CoverLine | null)>();
  for (const l of paper)
    l.cells.forEach((c, i) => {
      const [re, title] = COVERS.find(([x]) => x.test(c.text)) ?? [];
      if (!re || !title || /deductible/i.test(c.text)) return;
      const after = [c.text.replace(re, ''), ...l.cells.slice(i + 1, i + 5).map((x) => x.text)];
      // Only what belongs to this name: a second name on the same line has its own amount.
      const stop = after.findIndex((x, n) => n > 0 && COVERS.some(([y]) => y.test(x)));
      const mine = stop < 0 ? after : after.slice(0, stop);
      const text = mine.join('  ');
      if (text.length > 90) return;
      const n = mine.map((x) => amount(x)).find((x) => x !== null);
      const line: CoverLine | null = DENIED.test(text) ? { name: title, amount: null, covered: false }
        : n ? { name: title, amount: Number(n), covered: true } : /\bincluded\b/i.test(text) ? { name: title, amount: null, covered: true } : null;
      if (!line) return;
      const more = line.covered && besides(paper, l, l.cells.slice(i + 1, i + (stop < 0 ? 5 : stop)));
      if (more) line.more = more;
      const before = got.get(title);
      // Two amounts for one name, such as for two buildings: neither is the answer.
      if (before === undefined) got.set(title, line);
      else if (before && (before.amount !== line.amount || before.covered !== line.covered)) got.set(title, null);
    });
  return [...got.values()].filter((x) => x !== null);
}

// Which building

const DIRECTION = '(?:(?:[nsew]|north|south|east|west)\\.? ?)?';
/** "10568-62 Example Ave" has the numbers 10568 and 10562. "20446-20456" also stands for those between. */
function streetOf(b: Building) {
  for (const text of [b.address, b.name]) {
    const m = new RegExp(`^\\s*(\\d+(?:\\s*[-–&,]\\s*\\d+)*)\\s+${DIRECTION}([\\p{L}'’]{3,})`, 'iu').exec(text);
    if (!m) continue;
    const parts = m[1].split(/[^\d]+/).filter(Boolean);
    const numbers = parts.map((n) => Number(n.length < parts[0].length ? parts[0].slice(0, parts[0].length - n.length) + n : n));
    return { from: Math.min(...numbers), to: Math.max(...numbers), numbers, range: /[-–]/.test(m[1]), word: m[2] };
  }
  return null;
}

const PLACE = /\b(location|premises|property (address|location)|described|insured property|building address|situated)\b/i;

function buildingsIn(paper: Paper, buildings: Building[]): Hit[] {
  const hits: Hit[] = [];
  for (const b of buildings) {
    const s = streetOf(b);
    const re = s && new RegExp(`(?<![\\d-])(\\d{1,6})(?:\\s*[-–&,]\\s*\\d+)*\\s+${DIRECTION}${s.word}\\b`, 'giu');
    paper.forEach((l, at) => {
      const text = lineText(l);
      const right = re && [...text.matchAll(re)].some((m) => s.numbers.includes(Number(m[1])) || (s.range && Number(m[1]) >= s.from && Number(m[1]) <= s.to));
      const byName = !s && b.name.trim().length > 5 && text.toLowerCase().includes(b.name.trim().toLowerCase());
      // An address below "Location of premises" says more than the one the paper was mailed to.
      if (right || byName) hits.push(hit(b.id, l, paper.slice(Math.max(0, at - 3), at + 1).some((x) => PLACE.test(lineText(x))) ? 0 : 1));
    });
  }
  const best = Math.min(...hits.map((h) => h.rank));
  const all = different(hits);
  const placed = different(hits.filter((h) => h.rank === best));
  return placed.length === 1 ? placed : all;
}

/** "HARBOR MUTUAL INSURANCE CO." is easier to read as Harbor Mutual Insurance Co. */
const calm = (s: string) => (/\p{Ll}/u.test(s) ? s : s.replace(/[\p{L}'’]+/gu, (w, at: number) => (/^(LLC|LP|LLP|USA|US|NA|II|III)$/.test(w) || s[at + w.length] === '.' && w.length === 1 ? w : w[0] + w.slice(1).toLowerCase())));

const COMPANY = /\b(insurance|indemnity|casualty|assurance|mutual|underwriters|lloyd['’]?s|surety|reinsurance)\b/i;
const FIRM = /\b(company|co|corporation|corp|inc|group|exchange|london|association|mutual|ltd)\b\.?/i;
const PHONE = /(?:\(\d{3}\) ?|\b\d{3}[-. ])\d{3}[-. ]\d{4}\b/;

/** What the paper says, with the page and the line for each answer. */
export function readPolicy(paper: Paper, data: Pick<Data, 'buildings' | 'policies'>): PolicyReading {
  const found: PolicyReading['found'] = {};
  const why: PolicyReading['why'] = {};
  const put = (field: PolicyField, hits: Hit[], show: (v: string) => string = (v) => v) => {
    const one = different(hits);
    if (one.length === 1) found[field] = { value: one[0].value, page: one[0].page, quote: one[0].quote };
    else if (one.length > 1) why[field] = t('The document has more than one: {list}.', { list: one.slice(0, 4).map((h) => show(h.value)).join(', ') });
  };

  put('kind', kindOf(paper), (k) => t(k));
  put('buildingId', buildingsIn(paper, data.buildings), (id) => codeName(data.buildings.find((b) => b.id === id)));
  put('policyNumber', look(paper, { labels: [/\bpolicy (number|no\b|num\b|#|id\b)/i, /^policy\b(?=[\s:#]*[A-Z0-9-]*\d)/i], take: policyNumber, not: /\b(previous|prior|renewal of|renews|replac\w+|expiring|rewrite)\b/i, below: 8 }));

  // Company
  const known = [...new Set(data.policies.map((p) => p.company))].filter((c) => c.length > 4);
  const company = look(paper, { labels: [/\b(insurer a\b|insurance company|insurer|issuing company|insurance carrier|carrier|underwritten by|insurance is provided by|coverage (is )?provided by|issued by)\b(?! (agent|use))/i, /^company( name)?\b/i], take: (s) => (/^[\s:]/.test(s) || !s ? name(s) : name(s)), not: /\b(agent|producer|phone|claims?|insurers? [b-f]\b|affording)/i, below: 2 })
    .filter((h) => COMPANY.test(h.value) || FIRM.test(h.value) || known.some((k) => alike(k) === alike(h.value)));
  const heading = () => paper.filter((l) => l.page === paper[0].page).slice(0, 14).flatMap((l) => l.cells.flatMap((c) => {
    const v = name(c.text);
    return v && ((COMPANY.test(v) && FIRM.test(v) && !/\b(agency|brokers?|services|certificate)\b/i.test(v)) || known.some((k) => alike(k) === alike(v))) ? [hit(v, l, 0)] : [];
  })).slice(0, 1);
  // The name the office already uses, so the same company does not show up under two names.
  const usual = (h: Hit) => ({ ...h, value: known.find((k) => alike(h.value).startsWith(alike(k))) ?? calm(h.value) });
  put('company', (company.length ? company : paper.length ? heading() : []).map(usual));

  // Dates
  const starts = look(paper, { labels: [/\b(policy eff\w*|effective( date)?|inception( date)?|eff\.? date|start date)\b/i], take: (s) => datesIn(s)[0] ?? null, not: /\bendorsement|cancel|issue|retroactive/i, below: 8 });
  const stops = look(paper, { labels: [/\b(policy exp\w*|expiration( date)?|expir(es|y)( on| date)?|exp\.? date|end date)\b/i], take: (s) => datesIn(s)[0] ?? null, not: /\bcancel|prior|previous/i, below: 8 });
  const term = paper.flatMap((l, at) => {
    if (!/\b(policy|coverage) (period|term|dates?)\b|\bfrom\b.*\bto\b|\beffective dates?\b.*\b(to|through|expir\w+)\b/i.test(lineText(l))) return [];
    for (const until of [1, 2, 3, 4]) {
      const rows = paper.slice(at, at + until).filter((x) => x.page === l.page);
      const dates = datesIn(rows.map(lineText).join('  '));
      if (dates.length >= 2) return [{ from: dates[0], to: dates[1], line: rows[rows.length - 1], rank: /period|term/i.test(lineText(l)) ? 0 : 1 }];
    }
    return [];
  }).filter((x) => daysBetween(x.from, x.to) >= 27);
  const surest = term.filter((x) => x.rank === Math.min(...term.map((y) => y.rank)));
  if (surest.length) {
    put('startsOn', surest.map((x) => hit(x.from, x.line, 0)));
    put('endsOn', surest.map((x) => hit(x.to, x.line, 0)));
  } else {
    put('startsOn', starts);
    put('endsOn', stops);
  }
  if (found.startsOn && found.endsOn && daysBetween(found.startsOn.value, found.endsOn.value) < 27) { delete found.startsOn; delete found.endsOn; }

  // Amounts
  put('premium', look(paper, { labels: [/\btotal (estimated |annual |policy |term |advance )*premium\b(?! (for|paid))/i, /\b(annual|yearly|policy|term) premium\b/i, /^premium\b/i], take: amountFirst, not: /\b(minimum|deposit|installment|monthly|terrorism|tria|earned|return|additional|previous|last year)\b/i, below: 2 }), (v) => money(Number(v)));
  const days = found.startsOn && found.endsOn ? daysBetween(found.startsOn.value, found.endsOn.value) : 365;
  if (found.premium && (days < 330 || days > 400)) {
    why.premium = t('The document says {cost}, but not for one year.', { cost: money(Number(found.premium.value)) });
    delete found.premium;
  }
  const kind = found.kind?.value ?? '';
  const covers = coversIn(paper);
  const perAccident = [/\b(each|per) occurrence\b/i, /\bliability (and|&) medical expenses( limit)?\b/i, /\b(limit of (insurance|liability)|policy limit)\b/i];
  const forBuilding = [/^(coverage a\W*)?(buildings?|dwelling)( \d+)?( coverage| limit)?\b/i, /\b(limits? of (insurance|liability)|amount of insurance|policy limit|coverage limit|total insured value|blanket limit)\b/i];
  if (kind) put('limit', look(paper, { labels: /^(Liability|Umbrella)$/.test(kind) ? perAccident : forBuilding, take: amountFirst, not: /\bdeductible|ordinance|glass\b/i, below: 3 }), (v) => money(Number(v)));
  put('deductible', look(paper, { labels: [/\b(all other perils?|aop|all perils?|policy|property|building|per occurrence|each occurrence)( \w+)? deductible\b|\bdeductible\W+(all other perils?|aop|all perils?|per occurrence|each occurrence)\b/i, /^(deductible|ded)\b/i], take: amountFirst, not: /\b(wind|hail|water|theft|glass|flood|quake)\b/i, below: 3 }), (v) => money(Number(v)));
  if (!found.deductible && !why.deductible) {
    const share = paper.map((l) => /\bdeductible\b.{0,60}?(\d{1,2}(?:\.\d)?) ?%/i.exec(lineText(l))).find(Boolean);
    if (share) why.deductible = t('The document gives a percentage: {n}%.', { n: share[1] });
  }

  // People
  const agent = look(paper, { labels: [/^(your )?(insurance )?(agent|producer|broker|agency)( name)?( (and|&) (mailing )?address)?(?=\s*:|$)/i], take: name, not: /\b(code|no\.?|number|phone|signature|license)\b/i, below: 2 });
  if (different(agent).length) {
    const at = paper.findIndex((l) => l.page === agent[0].page && lineText(l).includes(agent[0].value));
    const cell = paper[at]?.cells.find((c) => c.text.includes(agent[0].value));
    const near = paper.slice(Math.max(0, at - 1), at + 7).filter((l) => l.page === agent[0].page).flatMap((l) => l.cells.filter((c) => cell && c.x < cell.end + 160 && c.end > cell.x - 40).map((c) => c.text)).filter((x) => !/\bfax\b/i.test(x));
    const phone = near.map((x) => PHONE.exec(x)?.[0]).find(Boolean);
    const { value } = agent[0];
    const person = calm(value.replace(PHONE, '').replace(/[\s,;:-]+$/, ''));
    put('contact', [{ ...agent[0], value: [person, PHONE.exec(value)?.[0] ?? phone].filter(Boolean).join(', ') }]);
  }
  put('insured', look(paper, { labels: [/\b(first )?named insured('?s name)?( ?(and|&|\/) ?(mailing )?address)?\b/i, /^(name of )?insured( name)?\b/i], take: name, not: /\badditional\b/i, below: 2 }).slice(0, 1).map((h) => ({ ...h, value: calm(h.value) })));
  put('lender', look(paper, { labels: [/^(first |1st )?(mortgagee|mortgage ?holder|lien ?holder|lender('?s name)?|loss payee)( name)?( ?(and|&) ?(mailing )?address)?\b/i], take: name, not: /\bclause|provision\b/i, below: 2 }).slice(0, 1).map((h) => ({ ...h, value: calm(h.value) })));
  return { found, covers, why };
}

/** The lines of a paper that mention what someone asked about, best first. */
const EMPTY = new Set('the a an and or of in on for to is are was what which when where who how why does do did can could would will much many this that these those it its my our we you i me policy policies insurance insured cover covers covered coverage include includes included say says tell about any if be have has with from el la los las un una de del que cual como cuanto cuanta es son esta este poliza seguro cubre cubierto dice por para con si'.split(' '));
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, '');
export const wordsAsked = (asked: string) => [...new Set(plain(asked).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !EMPTY.has(w)).map(stem))].filter((w) => w.length > 2);

export function passages(paper: Paper, asked: string, most = 3): { page: number; text: string }[] {
  const words = wordsAsked(asked);
  if (!words.length) return [];
  return paper.map((l, i) => {
    const text = plain(lineText(l)).split(/[^a-z0-9]+/).map(stem);
    return { i, page: l.page, score: words.filter((w) => text.some((x) => x === w || (w.length > 4 && x.startsWith(w)))).length };
  }).filter((x) => x.score > 0 && x.score >= Math.min(2, words.length)).sort((a, b) => b.score - a.score || a.i - b.i)
    .filter((x, n, all) => all.findIndex((y) => Math.abs(y.i - x.i) < 2) === n).slice(0, most).sort((a, b) => a.i - b.i)
    // With the lines around it: the line before may say the opposite, and a sentence often goes on.
    .map((x) => ({ page: x.page, text: paper.slice(Math.max(0, x.i - 1), x.i + 2).filter((l) => l.page === x.page).map(lineText).join(' ') }))
    // Cut short, it says so: half a sentence can sound like a yes.
    .map((x) => ({ ...x, text: x.text.length > 400 || !/[.!?:]$/.test(x.text) ? `${x.text.slice(0, 400)}…` : x.text }));
}
