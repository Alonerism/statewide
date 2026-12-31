import type { Building, Data, Day, Unit } from '@/data/types';
import { addDays, addMonths, plural, today } from './dates';
import { findRepairs, findRoute, groupRepairs, partsOf, summary, type Find } from './find';
import { say, t } from './language';
import { currentPolicies, levelOf, missingKinds } from './insurance';
import { getAlerts, leaseEnding, workersOf } from './logic';
import { markKinds } from './marks';
import { guessType, type RepairType } from './repairTypes';
import { allShots, pickShots, readReview, reviewAddress, type PhotoKind, type ReviewPick } from './review';

/** What comes back for something the office typed. Nothing here changes any data. */
export interface Answer {
  say: string;
  /** The page to open. */
  go?: string;
  /** The words on a button there, to point at. */
  point?: string;
  /** To pick from, when more than one thing fits. */
  choices?: { text: string; go: string }[];
  /** A new repair to look over. It is saved only when the person presses Save. */
  draft?: Draft;
}
export interface Draft { buildingId?: string; unitId?: string | null; title: string; details: string; urgent: boolean }

/** `left` are the words that were not understood. When there are any, Claude should have a look instead. */
export type Understood = Answer & { left: string[]; found: boolean };

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']s\b/g, '').replace(/[^a-z0-9#/-]+/g, ' ').trim();

/** In too many names and addresses to say which building is meant. */
const COMMON = new Set('the a of and at in on for by st street ave av avenue blvd boulevard rd road dr drive pl place way ln lane ct court house apartments apartment apts apt unit building bldg north south east west n s e w los angeles ca'.split(' '));
const SKIP = new Set(`show me us the a an all any every find see look up get give list open go to take bring please can could you i we want would like need of at in on for from with and or is are was were has have had there that this these it its what which who how many much did do does been be my our
  repair repairs job jobs request requests work works order orders problem problems issue issues history building buildings unit units apartment apartments apt place page happened thing things now right today currently ever
  muestrame muestra ver abre abrir busca buscar quiero dame lista los las el la un una unos todas todos de del en por para con y o que cual cuales cuantas cuantos hay son es fue reparacion reparaciones trabajo trabajos problema problemas edificio edificios apartamento apartamentos apto pagina favor`.split(/\s+/));

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
const pad = (n: number) => String(n).padStart(2, '0');

const TYPES: [RegExp, RepairType][] = [
  [/\b(plumbing|plumber|plomeria)\b/, 'water'], [/\b(electrical|electricity|electric|electricidad)\b/, 'power'], [/\b(heating|calefaccion)\b/, 'heat'],
  [/\b(appliances?|aparatos?)\b/, 'appliance'], [/\b(painting|paint|pintura)\b/, 'shell'],
];

export function ask(data: Data, asked: string, now: Day = today()): Understood {
  let text = ` ${plain(asked)} `;
  /** Takes the first match out of the text. */
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(text);
    if (m) text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ');
    return m;
  };
  const f: Find = {};

  const how = /^ (how (do|can|would) (i|we|you)|how to|where (do|can) (i|we)|como)\b/.test(text);
  if (how) {
    const known = HOW.find((h) => h.about.test(text));
    if (known) return { say: t(known.text), go: known.go, point: known.point, left: [], found: true };
  }

  // Dates
  const year = Number(now.slice(0, 4));
  const last = take(/\b(?:last|past|previous|ultimos|ultimas) (\d+|two|three|six|twelve) (day|week|month|year|dia|semana|mes|ano)(?:e?s)?\b/);
  if (last) {
    const n = Number(last[1]) || { two: 2, three: 3, six: 6, twelve: 12 }[last[1]]!;
    const unit = last[2];
    f.from = /day|dia/.test(unit) ? addDays(now, -n) : /week|semana/.test(unit) ? addDays(now, -7 * n) : addMonths(now, -(/month|mes/.test(unit) ? n : 12 * n));
  } else if (take(/\b(this year|so far this year|este ano)\b/)) f.from = `${year}-01-01`;
  else if (take(/\b(last year|ano pasado)\b/)) [f.from, f.to] = [`${year - 1}-01-01`, `${year - 1}-12-31`];
  else if (take(/\b(this month|este mes)\b/)) f.from = `${now.slice(0, 7)}-01`;
  else if (take(/\b(last month|mes pasado)\b/)) [f.from, f.to] = [addMonths(`${now.slice(0, 7)}-01`, -1), addDays(`${now.slice(0, 7)}-01`, -1)];
  else if (take(/\b(this week|esta semana)\b/)) f.from = addDays(now, -new Date(`${now}T12:00`).getDay());
  else if (take(/\b(last week|semana pasada)\b/)) f.from = addDays(now, -7);
  else {
    const m = take(new RegExp(`\\b(since |after |in |from )?${MONTH}(?: (20\\d\\d))?\\b`));
    const y = m ? null : take(/\b(since |after |before |in |from |desde |en )?(20[0-4]\d)\b/);
    if (m) {
      const month = MONTHS.indexOf(m[2].slice(0, 3)) + 1;
      // A month without a year is the latest one that has begun.
      const which = m[3] ?? (month <= Number(now.slice(5, 7)) ? year : year - 1);
      f.from = `${which}-${pad(month)}-01`;
      if (!/since|after|from/.test(m[1] ?? '')) f.to = addDays(addMonths(f.from, 1), -1);
    } else if (y) {
      if (/before/.test(y[1] ?? '')) f.to = `${Number(y[2]) - 1}-12-31`;
      else f.from = `${/after/.test(y[1] ?? '') ? Number(y[2]) + 1 : y[2]}-01-01`;
      if (!/since|after|from|desde|before/.test(y[1] ?? '')) f.to = `${y[2]}-12-31`;
    }
  }

  // An apartment that is called one, before its number can be taken for a street number
  const label = take(/(?:\b(?:apt|apartment|unit|apto|apartamento)\b *#?|#) *([0-9][a-z0-9/-]*|[a-z]\d*|ph\d*)\b/)?.[1];

  // Buildings
  const score = new Map<Building, string[]>();
  const words = text.trim().split(' ');
  for (const b of data.buildings) {
    const own = new Set(plain(`${b.name} ${b.address} ${b.code}`).split(' ').filter((w) => w.length > 2 && !COMMON.has(w)));
    const hit = [...new Set(words.filter((w) => own.has(w)))];
    if (hit.length) score.set(b, hit);
  }
  let buildings: Building[] = [];
  if (score.size) {
    const most = Math.max(...[...score.values()].map((h) => h.length));
    buildings = [...score].filter(([, h]) => h.length === most).map(([b]) => b);
    // Only what the picked ones share, so a second building that was named stays among the words nobody understood.
    for (const w of score.get(buildings[0])!) take(new RegExp(` ${w}(?= )`));
    for (const w of plain(`${buildings[0].name} ${buildings[0].address}`).split(' ')) if (COMMON.has(w) && !SKIP.has(w)) take(new RegExp(` ${w}(?= )`));
  }

  const inPlace = (u: Unit) => !buildings.length || buildings.some((b) => b.id === u.buildingId);
  let units: Unit[] = [];
  if (label) units = data.units.filter((u) => inPlace(u) && plain(u.label) === label);
  else {
    const w = text.trim().split(' ').find((x) => /\d/.test(x) && data.units.some((u) => inPlace(u) && plain(u.label) === x));
    if (w) {
      units = data.units.filter((u) => inPlace(u) && plain(u.label) === w);
      take(new RegExp(` ${w.replace('/', '\\/')}(?= )`));
    }
  }
  if (label && !units.length) return { say: t('There is no apartment {label} there.', { label: label.toUpperCase() }), left: [], found: false };

  // Workers and tenants, by any part of their name that says who it is
  const rest = () => text.trim().split(' ').filter((w) => w.length > 2 && !SKIP.has(w) && !COMMON.has(w));
  const people = <T,>(list: T[], name: (x: T) => string) => {
    const hits = list.map((x) => ({ x, hit: plain(name(x)).split(' ').filter((w) => rest().includes(w)) })).filter((h) => h.hit.length);
    const most = Math.max(0, ...hits.map((h) => h.hit.length));
    return hits.filter((h) => h.hit.length === most);
  };
  // "by" is a worker far more often than the word before a group, so a name goes first.
  const does = people(workersOf(data), (w) => w);
  if (does.length === 1 && (does[0].hit.length > 1 || !guessable(does[0].hit[0]))) {
    f.worker = does[0].x;
    does[0].hit.forEach((w) => take(new RegExp(` (?:by )?${w}(?= )`)));
  }
  if (!units.length) {
    const lives = people(data.units.filter((u) => u.tenant && inPlace(u)), (u) => u.tenant).filter((h) => h.hit.some((w) => !guessable(w)));
    if (lives.length) {
      units = lives.map((h) => h.x);
      lives[0].hit.forEach((w) => take(new RegExp(` ${w}(?= )`)));
      take(/\b(tenant|tenants|lives?|living|inquilin[oa]s?|vive)\b/);
      take(/\bwhere\b/);
    }
  }

  // A new repair is filled in, and waits for Save.
  if (/^ (please )?(add|new|create|start|report|nueva|agregar?) (a |an |una )?(new |nueva )?(urgent |urgente )?(repair|request|work order|reparacion)\b/.test(` ${plain(asked)} `) && buildings.length < 2 && units.length < 2) {
    const urgent = Boolean(take(/\b(urgent|urgente)\b/));
    const said = /[:,] *([^:]+)$/.exec(asked)?.[1] ?? rest().filter((w) => !/^(add|new|create|start|report|nueva|agregar?)$/.test(w)).join(' ');
    const title = said.trim().slice(0, 80);
    const buildingId = units[0]?.buildingId ?? buildings[0]?.id;
    return { say: t('I filled in the form. Look it over and press Save.'), draft: { buildingId, unitId: units[0]?.id, title: title && title[0].toUpperCase() + title.slice(1), details: '', urgent }, left: [], found: true };
  }

  const at = buildings.length === 1 && !units.length ? buildings[0] : undefined;
  const here = at ? `${at.name}: ` : '';
  const answer = (text: string, go?: string, more: Partial<Answer> = {}): Understood => ({ say: text, go, ...more, left: rest(), found: true });

  // The Review page: photos and receipts, and how workers and buildings do
  const typeSaid = (): RepairType | undefined => {
    for (const [re, type] of TYPES) if (take(re)) return type;
    const w = rest().find((x) => guessType(x) !== 'other');
    if (w) take(new RegExp(` ${w}(?= )`));
    return w ? guessType(w) : undefined;
  };
  const receipts = take(/\b(receipts?|recibos?)\b/);
  if (receipts || take(/\b(photos?|pictures?|pics?|images?|fotos?|imagenes)\b/)) {
    const kinds: [RegExp, PhotoKind][] = [[/\b(before|antes)\b/, 'before'], [/\b(after|despues)\b/, 'after']];
    const named = receipts ? (['receipt'] as PhotoKind[]) : kinds.flatMap(([re, kind]) => (take(re) ? [kind] : []));
    if (!receipts) take(/\b(finished|done|work)\b/);
    const pick: Partial<ReviewPick> = { tab: 'photos', kind: named.length === 1 ? named[0] : '', worker: f.worker ?? '', type: typeSaid() ?? '', from: f.from ?? '', to: f.to ?? '' };
    const address = (b?: Building, u?: Unit) => reviewAddress({ ...pick, building: b?.id ?? '', unit: u?.id ?? '' });
    if (units.length > 1) return answer(t('More than one fits. Which one?'), undefined, { choices: units.slice(0, 8).map((u) => {
      const b = data.buildings.find((x) => x.id === u.buildingId);
      return { text: `${b?.name}, ${t('Apt {label}', { label: u.label })}`, go: address(b, u) };
    }) });
    if (!units.length && buildings.length > 1) return answer(t('More than one building fits. Which one?'), undefined, { choices: buildings.slice(0, 8).map((b) => ({ text: b.name, go: address(b) })) });
    const go = address(units[0] ? data.buildings.find((b) => b.id === units[0].buildingId) : at, units[0]);
    const shown = readReview(decodeURIComponent(go));
    const n = pickShots(allShots(data), shown, now).filter((x) => !shown.kind || x.kind === shown.kind).length;
    return answer(`${plural(n, receipts ? 'receipt' : 'photo')}.`, go);
  }
  const judged = /\b(compared?|comparison|comparar?|better|worse|best|worst|faster|fastest|slower|slowest|performance|performing|doing|mejor|peor)\b/;
  const aboutWorkers = /\b(workers?|who|trabajador(es)?|quien)\b/;
  if (judged.test(text) && !units.length && !buildings.length && (f.worker || aboutWorkers.test(text) || /\b(buildings|edificios)\b/.test(text))) {
    const tab = f.worker || aboutWorkers.test(text) ? 'workers' : 'buildings';
    while (take(judged));
    while (take(aboutWorkers));
    take(/\b(most|than|others?|against)\b/);
    const go = reviewAddress({ tab, worker: f.worker ?? '', type: tab === 'workers' ? typeSaid() ?? '' : '', from: f.from ?? '', to: f.to ?? '' });
    return answer(f.worker ? t('Here is how {name} does next to the others.', { name: f.worker }) : tab === 'workers' ? t('Here are the workers side by side.') : t('Here are the buildings side by side.'), go);
  }

  // Marks on apartments, by the name the office gave them
  const mark = markKinds(data).find((k) => [k.name, t(k.name)].some((name) => plain(name) && take(new RegExp(` ${plain(name).replace(/[-/]/g, '\\$&')}(?= )`))));
  if (mark || take(/\b(marked|marks?|marcad[oa]s?|marcas?)\b/)) {
    const has = data.units.filter((u) => inPlace(u) && u.marks?.some((m) => !mark || m.kindId === mark.id));
    const what = mark ? `${t(mark.name)}: ` : '';
    return answer(`${here}${what}${plural(has.length, 'apartment')}.`, at ? `building-${at.id}-apartments` : mark ? `apartments-marked-${mark.id}` : 'apartments-marked');
  }

  // Groups
  const by = take(/\b(?:by|per|each|which|what|por|cual|que) (building|apartment|unit|worker|type|kind|year|edificio|apartamento|trabajador|tipo|ano)s?\b/)?.[1];
  if (by) f.by = /building|edificio/.test(by) ? 'building' : /apart|unit/.test(by) ? 'unit' : /worker|trabaj/.test(by) ? 'worker' : /type|kind|tipo/.test(by) ? 'type' : 'year';
  else if (take(/\bwho\b/)) f.by = 'worker';
  const most = Boolean(take(/\b(the most|most|mas)\b/));

  // The state of the work
  const starts = /^ (please )?open\b/.test(` ${plain(asked)} `);
  if (take(/\b(urgent|emergency|emergencies|urgentes?|emergencias?)\b/)) f.state = 'urgent';
  else if (take(/\b(late|overdue|stuck|delayed|atrasad[oa]s?)\b/)) f.state = 'late';
  else if (take(/\b(closed|finished|done|completed|fixed|cerrad[oa]s?|terminad[oa]s?)\b/)) f.state = 'closed';
  else if (take(/\b(still open|unfinished|pending|not fixed|abiert[oa]s?|pendientes?)\b/) || (!starts && take(/\bopen\b/))) f.state = 'open';

  // Pages
  if (take(/\b(insurance|insured|policy|policies|seguros?|polizas?)\b/)) {
    const current = currentPolicies(data, at?.id);
    take(/\b(soon|pronto)\b/);
    take(/\b(renew|renewals?|renewing|expire|expires|expired|expiring|ends?|ending|due|missing|company|companies|vence|vencen|vencid[oa]s?)\b/);
    const ended = current.filter((p) => levelOf(p, now) === 'late').length;
    const soon = current.filter((p) => levelOf(p, now) === 'soon').length;
    const missing = (at ? [at] : data.buildings).reduce((n, b) => n + missingKinds(data, b.id).length, 0);
    const calendar = Boolean(take(/\b(calendar|calendario)\b/));
    return answer(`${here}${t('{n} policies on file. {ended} ended, {soon} to renew soon, {missing} missing.', { n: current.length, ended, soon, missing })}`,
      at ? `building-${at.id}-insurance` : calendar ? 'insurance-calendar' : take(/\b(agents?|agentes?)\b/) ? 'insurance-agents' : 'insurance');
  }
  if (take(/\b(vacant|vacancy|vacancies|empty|vacantes?|vacios?)\b/)) {
    const n = data.units.filter((u) => !u.tenant && inPlace(u)).length;
    return answer(`${here}${t('{n} vacant.', { n: plural(n, 'apartment') })}`, at ? `building-${at.id}-apartments` : 'apartments-vacant');
  }
  if (take(/\b(leases?|contratos?)\b/)) {
    take(/\b(ends?|ending|expiring|expires?|soon|up|vencen?|pronto)\b/);
    const n = data.units.filter((u) => inPlace(u) && leaseEnding(u, now)).length;
    return answer(`${here}${t('{n} with a lease that ended or ends within 60 days.', { n: plural(n, 'apartment') })}`, at ? `building-${at.id}-apartments` : 'apartments-ending');
  }
  if (take(/\b(compare|comparison|comparar?)\b/) && (at || units.length === 1)) return answer(t('Compared with the others.'), at ? `building-${at.id}-compare` : `unit-${units[0].id}-compare`);
  if (take(/\b(weekly check|weekly|to check|revision semanal)\b/)) return answer(t('Here is the weekly check.'), 'check');
  if (!f.by && take(/\b(workers|trabajadores)\b/)) return answer(t('Here are the workers.'), 'repairs-workers');
  if (take(/\b(calendar|visits|calendario|visitas)\b/)) return answer(t('Here are the planned visits.'), 'repairs-calendar');
  if (take(/\b(needs? (me|us|attention)|alerts?|to do|alertas?)\b/)) {
    const n = getAlerts(data, now).length;
    return answer(t('{n} to look at.', { n: plural(n, 'thing') }), 'home');
  }

  // A kind of repair, or words from its title
  for (const [re, type] of TYPES) if (!f.type && take(re)) f.type = type;
  const known = rest().filter((w) => guessable(w) || data.repairs.some((r) => ` ${plain(r.title)}`.includes(` ${w}`)));
  known.forEach((w) => take(new RegExp(` ${w}(?= )`)));
  if (known.length) f.words = known.join(' ');
  if (starts && (f.words || f.type || /\b(repairs?|jobs?|requests?)\b/.test(plain(asked))) && !units.length && !f.state) f.state = 'open';
  if (take(/\b(cost|costs|spent|spend|spending|money|expensive|paid|costo|gastamos|gasto|dinero)\b/)) f.by ??= at || units.length ? 'year' : 'building';

  const filters = Boolean(f.type || f.words || f.worker || f.state || f.from || f.to || f.by);
  if (units.length > 1) {
    const choices = units.slice(0, 8).map((u) => ({ text: `${data.buildings.find((b) => b.id === u.buildingId)?.name}, ${t('Apt {label}', { label: u.label })}`, go: filters ? findRoute({ ...f, unit: u.id }) : `unit-${u.id}` }));
    return answer(t('More than one fits. Which one?'), undefined, { choices });
  }
  if (units.length) {
    const u = units[0];
    const where = `${data.buildings.find((b) => b.id === u.buildingId)?.name}, ${t('Apt {label}', { label: u.label })}`;
    if (!filters) return answer(`${where}. ${u.tenant || t('Vacant')}. ${summary(findRepairs(data, { unit: u.id }, now))}`, `unit-${u.id}`);
    f.unit = u.id;
  } else if (buildings.length) {
    if (!filters && buildings.length === 1 && !/\b(repairs|jobs|reparaciones|trabajos)\b/.test(plain(asked))) return answer(`${buildings[0].name}. ${summary(findRepairs(data, { buildings: [buildings[0].id] }, now))}`, `building-${buildings[0].id}`);
    if (!filters && buildings.length > 1) return answer(t('More than one building fits. Which one?'), undefined, { choices: buildings.slice(0, 8).map((b) => ({ text: b.name, go: `building-${b.id}` })) });
    f.buildings = buildings.map((b) => b.id);
  } else if (!filters) {
    if (/\b(repairs|jobs|requests|reparaciones|trabajos)\b/.test(plain(asked))) return answer(t('Here are the open repairs.'), 'repairs');
    if (/\b(apartments|units|apartamentos)\b/.test(plain(asked))) return answer(t('Here are all apartments.'), 'apartments');
    if (/\b(home|buildings|inicio|edificios)\b/.test(text)) { take(/\b(home|inicio)\b/); return answer(t('Here are all buildings.'), 'home'); }
    return { say: '', left: rest(), found: false };
  }
  return { ...describe(data, f, now, most), left: rest(), found: true };
}

/** What a search found, in a sentence, and the page that shows it. */
export function describe(data: Data, f: Find, now: Day = today(), most = false): Answer {
  const list = findRepairs(data, f, now);
  const parts = partsOf(data, f).map((p) => p.text).join(', ');
  const top = f.by && list.length ? groupRepairs(data, list, f.by)[0] : undefined;
  const lead = top && (most || f.by !== 'year') ? ` ${t('Most: {name}, {n}.', { name: top.name, n: top.repairs.length })}` : '';
  return { say: `${parts && `${parts}: `}${summary(list)}${lead}`, go: findRoute(f) };
}

/** True for a word that names a kind of problem, such as "sink". */
const guessable = (w: string) => guessType(w) !== 'other' || /^(clog|broken|noise|smell|bug|roach|pest|mold|elevator|gate)/.test(w);

/** How to do something: what was asked about, the page, the button there to point at, and what to say. */
const HOW = [
  { about: /\b(add|enter|save|new|agreg\w*|anad\w*)\b.*\b(policy|insurance|seguro|poliza)\b/, go: 'insurance', point: say('Add policy'), text: say('Press the button that is lit up, here at the top.') },
  { about: /\b(add|new|agreg\w*|anad\w*)\b.*\b(workers?|trabajador\w*)\b/, go: 'workers', point: say('Add a worker'), text: say('Press the button that is lit up, here at the top.') },
  { about: /\b(add|new|report|start|agreg\w*|nuev\w*)\b.*\b(repair|request|work order|reparacion)\b/, go: 'repairs', point: say('New repair'), text: say('Press the button that is lit up. It is on every page.') },
  { about: /\b(close|finish|cerrar)\b.*\b(repairs?|jobs?|reparacion\w*|trabajos?)\b/, go: 'check', point: undefined, text: say('Finished work is closed here, after the call with the manager.') },
];
