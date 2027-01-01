import type { Data, Day, Policy } from '@/data/types';
import { money, plural, relative, showDay, today } from './dates';
import { covers, currentPolicies, levelOf, previousPolicy, readAgent } from './insurance';
import { say, t } from './language';
import { codeName } from './logic';

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** What someone may call the things that a policy covers. */
const THINGS: [RegExp, string][] = [
  [/\b(earthquakes?|quake|terremotos?|sismos?)\b/, 'Earthquake'], [/\b(flood\w*|inundacion\w*)\b/, 'Flood'], [/\b(sewer|sewage|drains?|back(ed)? ?up|drenaje|alcantarilla\w*)\b/, 'Water and sewer backup'],
  [/\b(rents?|lost rent|loss of rent|income|rentas?|alquiler)\b/, 'Lost rent'], [/\b(contents|furniture|personal property|contenido|muebles)\b/, 'Contents'], [/\b(boiler|equipment|elevator|caldera|equipos?|elevador)\b/, 'Equipment breakdown'],
  [/\b(code|ordinance|codigo)\b/, 'Building code upgrades'], [/\b(slip\w*|falls?|injur\w*|accidents?|sued?|lawsuits?|caidas?|accidentes?|demandas?|heridos?)\b/, 'Each accident'], [/\b(medical|doctor|medicos?)\b/, 'Medical costs'],
  [/\b(wind|hail|storms?|viento|granizo|tormentas?)\b/, 'Wind and hail'], [/\b(mold|mould|moho)\b/, 'Mold'], [/\b(assault|agresion)\b/, 'Assault'], [/\b(habitability|habitabilidad)\b/, 'Habitability claims'],
  [/\b(building|edificio|roof|techo)\b/, 'Building'],
];

export const POLICY_QUESTIONS = [say('When does it end?'), say('What does it cost per apartment?'), say('Does it cover flood?'), say('Who do I call?')];

/**
 * Answers a question about one policy from what is saved with it. Null when that is not enough: the words of the paper itself,
 * or Claude, are then the next place to look. It never says that something is covered unless the policy's details say so.
 */
export function askPolicy(data: Data, p: Policy, asked: string, now: Day = today()): string | null {
  const q = plain(asked);
  const has = (re: RegExp) => re.test(q);
  const none = (what: string) => t('{what} is not filled in for this policy.', { what });
  const units = data.units.filter((u) => u.buildingId === p.buildingId).length;
  const { name, reach } = readAgent(p.contact);

  const thing = THINGS.find(([re]) => re.test(q))?.[1];
  if (thing && has(/\b(cover\w*|includ\w*|pays?|protect\w*|if|have|happens?|excluded?|cubr\w*|cubiert\w*|inclu\w*|pag\w*|si|limit|up to|how much|cuanto)\b/) && !has(/\b(cost|costs|premium|cuesta|deductible|deducible)\b/)) {
    const line = p.covers?.find((c) => c.name === thing);
    if (line) return !line.covered ? t('No. {thing}: not covered by this policy.', { thing: t(thing) }) : line.amount === null ? t('Yes. {thing}: included.', { thing: t(thing) }) : t('Yes. {thing}: up to {amount}.', { thing: t(thing), amount: money(line.amount) });
    if (covers(p, thing)) return p.limit === null ? t('Yes, this is the {kind} policy. How much it pays is not filled in.', { kind: t(p.kind).toLowerCase() }) : t('Yes, this is the {kind} policy. It pays up to {amount}.', { kind: t(p.kind).toLowerCase(), amount: money(p.limit) });
    const other = currentPolicies(data, p.buildingId).find((x) => x.id !== p.id && levelOf(x, now) !== 'late' && (covers(x, thing) || x.covers?.some((c) => c.name === thing && c.covered)));
    if (other) return t('This policy’s details don’t mention it. The building’s {kind} policy from {company} does.', { kind: t(other.kind).toLowerCase(), company: other.company });
    return null;
  }
  if (has(/\b(deductible|out of pocket|deducible)\b/)) return p.deductible === null ? none(t('Deductible')) : t('The deductible is {amount}. StateWide pays that much first.', { amount: money(p.deductible) });
  if (has(/\b(number|numero)\b/) && !has(/\b(phone|call|telefono)\b/)) return p.policyNumber ? t('Policy number: {number}.', { number: p.policyNumber }) : none(t('Policy number'));
  if (has(/\b(lender|bank|mortgage\w*|loan|banco|hipoteca|prestamo)\b/)) return p.lender ? t('Lender: {name}.', { name: p.lender }) : none(t('Lender'));
  if (has(/\b(whose|named?|owner|insured|nombre|dueno|asegurado)\b/) && !has(/\b(agent|company|agente)\b/)) return p.insured ? t('It is in the name of {name}.', { name: p.insured }) : none(t('In the name of'));
  if (has(/\b(agent|broker|call|phone|contact|email|who|agente|llam\w*|telefono|quien)\b/)) return name ? [t('Your agent is {name}.', { name }), reach || t('No phone number is written down.')].join(' ') : none(t('Agent'));
  const last = previousPolicy(data, p);
  if (has(/\b(more|less|change\w*|difference|compared?|last year|before|went up|increase\w*|mas|menos|cambi\w*|subio|antes|ano pasado)\b/)) {
    if (!last) return t('There is no earlier year on file to compare with.');
    if (p.premium === null || last.premium === null) return none(t('Yearly cost'));
    const gap = p.premium - last.premium;
    return gap === 0 ? t('It costs the same as the year before, {cost}.', { cost: money(p.premium) }) : t(gap > 0 ? 'It costs {gap} more than the year before: {now} now, {before} then.' : 'It costs {gap} less than the year before: {now} now, {before} then.', { gap: money(Math.abs(gap)), now: money(p.premium), before: money(last.premium) });
  }
  if (has(/\b(cost|costs|premium|price|expensive|a month|monthly|per (apartment|unit)|how much (is|do we)|cuesta|costo|precio|prima|pagamos|al mes)\b/)) {
    if (p.premium === null) return none(t('Yearly cost'));
    return [t('{cost} a year, about {month} a month.', { cost: money(p.premium), month: money(Math.round(p.premium / 12)) }), units > 0 && t('That is about {each} a year for each of the {n}.', { each: money(Math.round(p.premium / units)), n: plural(units, 'apartment') })].filter(Boolean).join(' ');
  }
  if (has(/\b(end|ends|ending|expir\w*|renew\w*|until|how long|active|valid|vence|vencer?|renov\w*|hasta|vigente)\b/)) return [levelOf(p, now) === 'late' ? t('It ended {when}, on {day}.', { when: relative(p.endsOn, now), day: showDay(p.endsOn) }) : t('It ends {when}, on {day}.', { when: relative(p.endsOn, now), day: showDay(p.endsOn) }), p.renewalStartedOn && t('The renewal was started on {day}.', { day: showDay(p.renewalStartedOn) })].filter(Boolean).join(' ');
  if (has(/\b(start\w*|since|begin\w*|began|empez\w*|empieza|desde)\b/)) return t('It started on {day}.', { day: showDay(p.startsOn) });
  if (has(/\b(company|insurer|compania|aseguradora)\b/)) return t('{company} insures {building}.', { company: p.company, building: codeName(data.buildings.find((b) => b.id === p.buildingId)) });
  if (has(/\b(limit|up to|the most|maximum|limite|maximo|hasta cuanto)\b/)) return p.limit === null ? none(t('Pays up to')) : t('It pays up to {amount}.', { amount: money(p.limit) });
  if (/\b(what|which|que)\b.*\b(cover\w*|includ\w*|cubre|incluye)\b/.test(q) && p.covers?.length) {
    const list = (yes: boolean) => p.covers!.filter((c) => c.covered === yes).map((c) => (c.amount === null ? t(c.name) : `${t(c.name)} (${money(c.amount)})`)).join(', ');
    return [list(true) && t('Covered: {list}.', { list: list(true) }), list(false) && t('Not covered: {list}.', { list: list(false) })].filter(Boolean).join(' ');
  }
  return null;
}
