import type { Building, Data, Day, Policy } from '@/data/types';
import { addMonths, daysBetween, money, plural, relative, showDay, today } from './dates';
import { say, t } from './language';
import { codeName, type Alert } from './logic';

export const POLICY_WARNING_DAYS = 60;
/** A warning goes out at each of these points, unless the office picked others, and once more when the policy has ended. */
export const NOTICE_DAYS = [60, 30, 7];
/** Policies that ended longer ago than this are old paperwork being typed in, not news. */
const ENDED_NOTICE_DAYS = 30;

/** What every building is expected to carry. */
export const EXPECTED_KINDS = [say('Property'), say('Liability')] as string[];
export const POLICY_KINDS = [...EXPECTED_KINDS, say('Property and liability'), say('Earthquake'), say('Flood'), say('Umbrella'), say('Workers compensation')];
/** Kinds are kept in English, whichever language they were picked in. */
export const savedKind = (shown: string) => POLICY_KINDS.find((k) => t(k).toLowerCase() === shown.trim().toLowerCase()) ?? shown.trim();

export type Level = 'late' | 'soon' | 'ok';

/** The newest policy of its line, still needed. It may already have ended. */
export const isCurrent = (p: Policy) => !p.renewedById && !p.closedOn;

export function currentPolicies(data: Data, buildingId?: string): Policy[] {
  return data.policies
    .filter((p) => isCurrent(p) && (buildingId === undefined || p.buildingId === buildingId))
    .sort((a, b) => a.endsOn.localeCompare(b.endsOn));
}

/** Policies the office marked as no longer needed. */
export const closedPolicies = (data: Data, buildingId: string) =>
  data.policies.filter((p) => p.buildingId === buildingId && p.closedOn && !p.renewedById).sort((a, b) => b.endsOn.localeCompare(a.endsOn));

export const previousPolicy = (data: Data, p: Policy) => data.policies.find((x) => x.renewedById === p.id);

/** The policies this one replaced, newest first. */
export function earlierPolicies(data: Data, p: Policy): Policy[] {
  const chain: Policy[] = [];
  let before = previousPolicy(data, p);
  while (before && before.id !== p.id && !chain.includes(before)) {
    chain.push(before);
    before = previousPolicy(data, before);
  }
  return chain;
}

export function levelOf(p: Policy, now: Day = today()): Level {
  const left = daysBetween(now, p.endsOn);
  return left < 0 ? 'late' : left <= POLICY_WARNING_DAYS ? 'soon' : 'ok';
}

/** True when the kind covers what is asked for: "Property and liability" covers both. */
export const covers = (p: Policy, kind: string) => p.kind.toLowerCase().includes(kind.toLowerCase());

export const missingKinds = (data: Data, buildingId: string) =>
  EXPECTED_KINDS.filter((k) => !currentPolicies(data, buildingId).some((p) => covers(p, k)));

/** A new policy that picks up where the old one ends, for the same length of time. */
export function renewalDraft(p: Policy): Omit<Policy, 'id'> {
  return {
    ...p,
    startsOn: p.endsOn,
    endsOn: addMonths(p.endsOn, termMonths(p)),
    renewedById: null,
    renewalStartedOn: null,
    closedOn: null,
    notes: '',
    files: [],
  };
}

/** The policy from the year before, to fill in the history. It is replaced by the one it is based on. */
export function earlierDraft(p: Policy): Omit<Policy, 'id'> {
  return {
    ...p,
    startsOn: addMonths(p.startsOn, -termMonths(p)),
    endsOn: p.startsOn,
    renewedById: p.id,
    renewalStartedOn: null,
    closedOn: null,
    policyNumber: '',
    premium: null,
    notes: '',
    files: [],
  };
}

const termMonths = (p: Policy) => Math.max(1, Math.round(daysBetween(p.startsOn, p.endsOn) / 30.44));

export interface Change {
  text: string;
  /** null when it is only different, not better or worse. */
  better: boolean | null;
}

type Terms = Pick<Policy, 'company' | 'premium' | 'limit' | 'deductible' | 'startsOn'>;

/** What is different from the policy being replaced, in plain words. */
export function changes(before: Policy, after: Terms): Change[] {
  const list: Change[] = [];
  const gap = daysBetween(before.endsOn, after.startsOn);
  if (gap > 0) list.push({ text: t('{days} without cover, from {from} to {to}', { days: plural(gap, 'day'), from: showDay(before.endsOn), to: showDay(after.startsOn) }), better: false });
  const amount = (name: string, a: number | null, b: number | null, moreIsBetter: boolean) => {
    if (a === null || b === null || a === b) return;
    list.push({ text: t(b > a ? '{name} goes up from {from} to {to}' : '{name} goes down from {from} to {to}', { name, from: money(a), to: money(b) }), better: b > a === moreIsBetter });
  };
  amount(t('Yearly cost'), before.premium, after.premium, false);
  amount(t('The most it pays'), before.limit, after.limit, true);
  amount(t('Deductible'), before.deductible, after.deductible, false);
  if (after.company.trim() && after.company.trim() !== before.company) list.push({ text: t('Moves from {from} to {to}', { from: before.company, to: after.company.trim() }), better: null });
  return list;
}

/** Policies to renew and buildings with nothing on file, for the office's to-do list. */
export function policyAlerts(data: Data, now: Day = today()): Alert[] {
  const alerts: Alert[] = [];
  for (const p of currentPolicies(data)) {
    const level = levelOf(p, now);
    if (level === 'ok') continue;
    const ended = level === 'late';
    alerts.push({
      id: `policy-${p.id}`,
      level,
      title: ended ? t('{kind} insurance has expired', { kind: t(p.kind) }) : t('Renew {kind} insurance', { kind: t(p.kind).toLowerCase() }),
      detail: [p.company, t(ended ? 'ended {when}' : 'ends {when}', { when: relative(p.endsOn, now) }), p.renewalStartedOn && t('renewal started')].filter(Boolean).join(', '),
      buildingId: p.buildingId,
      href: `building-${p.buildingId}-insurance`,
      rank: daysBetween(now, p.endsOn),
    });
  }
  for (const b of data.buildings) {
    if (currentPolicies(data, b.id).length) continue;
    alerts.push({
      id: `uninsured-${b.id}`,
      level: 'soon',
      title: t('No insurance on file'),
      detail: t('Add the policy to get renewal alerts'),
      buildingId: b.id,
      href: `building-${b.id}-insurance`,
      rank: 20,
    });
  }
  return alerts;
}

export interface Notice {
  /** Record this once the email is sent, and skip any notice whose key was recorded. */
  key: string;
  policyId: string;
  buildingId: string;
  daysLeft: number;
  subject: string;
  text: string;
  /** One line, for a text message. */
  short: string;
}

/**
 * The renewal emails that are due. Safe to call every day: a policy gives one notice at a time,
 * for the latest point it has passed, so a missed day never sends a pile of old warnings.
 */
export function policyNotices(data: Data, now: Day = today(), days = data.updates?.before ?? NOTICE_DAYS): Notice[] {
  return currentPolicies(data).flatMap((p) => {
    const daysLeft = daysBetween(now, p.endsOn);
    const point = daysLeft < 0 ? 'ended' : [...days].sort((a, b) => a - b).find((d) => daysLeft <= d);
    if (point === undefined || daysLeft < -ENDED_NOTICE_DAYS) return [];
    const building = data.buildings.find((b) => b.id === p.buildingId) as Building;
    const ends = `${daysLeft < 0 ? 'ended' : 'ends'} ${relative(p.endsOn, now)}`;
    const lines = [
      `The ${p.kind.toLowerCase()} insurance for ${codeName(building)} (${building.address}) ${ends}, on ${showDay(p.endsOn)}.`,
      '',
      `Insurance company: ${p.company}`,
      p.policyNumber !== '' && `Policy number: ${p.policyNumber}`,
      p.contact !== '' && `Agent: ${p.contact}`,
      p.premium !== null && `Yearly cost: ${money(p.premium)}`,
      p.renewalStartedOn ? `Renewal started: ${showDay(p.renewalStartedOn)}` : 'Nobody has marked the renewal as started.',
    ];
    return [{
      key: `${p.id}:${p.endsOn}:${point}`,
      policyId: p.id,
      buildingId: p.buildingId,
      daysLeft,
      subject: `${codeName(building)}: ${p.kind.toLowerCase()} insurance ${ends}`,
      text: lines.filter((l) => l !== false).join('\n'),
      short: `StateWide: ${codeName(building)}, ${p.kind.toLowerCase()} insurance ${ends}, on ${showDay(p.endsOn)}.${p.contact ? ` Agent: ${p.contact}` : ''}`,
    }];
  });
}

/** The kinds to show side by side: the expected ones first, then whatever else any building has. */
export function kindColumns(data: Data): string[] {
  const other = currentPolicies(data).filter((p) => !EXPECTED_KINDS.some((k) => covers(p, k))).map((p) => p.kind);
  return [...EXPECTED_KINDS, ...new Set(other)];
}

/** Splits "Karen Whitlow, 555-0188" into the person and how to reach them. */
export function readAgent(contact: string): { name: string; reach: string } {
  const at = contact.search(/[,;(\d]/);
  return at < 0 ? { name: contact.trim(), reach: '' } : { name: contact.slice(0, at).trim(), reach: contact.slice(at).replace(/^[,;\s]+/, '').trim() };
}

export interface AgentGroup {
  /** Empty for policies with nobody written down. */
  name: string;
  reach: string;
  policies: Policy[];
  buildings: { building: Building; policies: Policy[] }[];
}

/** Which buildings and policies each insurance agent looks after. Those without an agent come last. */
export function agentGroups(data: Data): AgentGroup[] {
  const groups = new Map<string, AgentGroup>();
  for (const p of currentPolicies(data)) {
    const { name, reach } = readAgent(p.contact);
    const key = name.toLowerCase();
    const g = groups.get(key) ?? { name, reach, policies: [], buildings: [] };
    g.reach ||= reach;
    g.policies.push(p);
    groups.set(key, g);
  }
  for (const g of groups.values())
    g.buildings = data.buildings
      .map((building) => ({ building, policies: g.policies.filter((p) => p.buildingId === building.id) }))
      .filter((x) => x.policies.length > 0);
  return [...groups.values()].sort((a, b) => Number(!a.name) - Number(!b.name) || a.name.localeCompare(b.name));
}
