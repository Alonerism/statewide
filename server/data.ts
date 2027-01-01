import type { Building, Data, InsuranceUpdates, Manager, MarkKind, Note, Photo, Policy, PolicyFile, Reminder, Repair, Unit, User, Worker } from '../src/data/types';
import type { Db } from './db';

type Queryable = Pick<Db, 'query'>;

/** Narrows a read to some records. Leaving a field out means no limit. */
interface Only {
  buildings?: string[];
  ids?: string[];
}

async function rows<T>(db: Queryable, sql: string, only: Only): Promise<T[]> {
  return (await db.query(sql, [only.buildings ?? null, only.ids ?? null])).rows as T[];
}

const limit = (building: string, id: string) =>
  `($1::text[] is null or ${building} = any($1)) and ($2::text[] is null or ${id} = any($2))`;

export const readBuildings = (db: Queryable, only: Only = {}) =>
  rows<Building>(db, `select id, code, name, address, notes, color from buildings where ${limit('id', 'id')} order by name, id`, only);

export const readUnits = (db: Queryable, only: Only = {}) =>
  rows<Unit>(db, `select id, building_id as "buildingId", label, tenant, phone, notes, rent, lease_ends_on as "leaseEndsOn",
    coalesce((select json_agg(json_build_object('name', t.name, 'until', t.until) order by t.until desc, t.id desc) from past_tenants t where t.unit_id = units.id), '[]') as past,
    coalesce((select json_agg(json_build_object('id', m.id, 'kindId', m.kind_id, 'reason', m.reason, 'by', m.marked_by, 'on', m.marked_on, 'tenant', m.tenant) order by m.created_at, m.id)
      from unit_marks m where m.unit_id = units.id and m.removed_at is null), '[]') as marks
    from units where removed_at is null and ${limit('building_id', 'id')} order by building_id, label`, only);

/** Office only. */
export const readMarkKinds = async (db: Queryable): Promise<MarkKind[]> =>
  (await db.query('select id, name, color from mark_kinds where removed_at is null order by created_at, id')).rows;

export async function readPolicies(db: Queryable, only: Only = {}): Promise<Policy[]> {
  const policies = await rows<Policy>(db, `select id, building_id as "buildingId", kind, company, policy_number as "policyNumber", contact, premium,
    coverage_limit as "limit", deductible, starts_on as "startsOn", ends_on as "endsOn", renewed_by_id as "renewedById",
    renewal_started_on as "renewalStartedOn", closed_on as "closedOn", insured, lender, covers, caveats, notes
    from policies where deleted_at is null and ${limit('building_id', 'id')} order by starts_on, id`, only);
  const files = await rows<PolicyFile & { policyId: string }>(db, `select f.id, f.policy_id as "policyId", f.name, f.added_on as "on", '/api/files/' || f.id as url
    from policy_files f join policies p on p.id = f.policy_id
    where f.removed_at is null and p.deleted_at is null and ${limit('p.building_id', 'p.id')} order by f.created_at, f.id`, only);
  const byId = new Map(policies.map((p) => [p.id, Object.assign(p, { files: [] as PolicyFile[] })]));
  for (const { policyId, ...f } of files) byId.get(policyId)?.files.push(f);
  return policies;
}

export const readReminders = (db: Queryable, only: Only = {}) =>
  rows<Reminder>(db, `select id, building_id as "buildingId", title, due_on as "dueOn", every_months as "everyMonths", done_on as "doneOn", closed
    from reminders where ${limit('building_id', 'id')} order by due_on, id`, only);

export async function readRepairs(db: Queryable, only: Only = {}): Promise<Repair[]> {
  const repairs = await rows<Repair>(db, `select id, number, building_id as "buildingId", unit_id as "unitId", title, details, urgent, type, status, worker,
    scheduled_on as "scheduledOn", reported_on as "reportedOn", done_on as "doneOn", work_done as "workDone", cost, hours, finished_on as "finishedOn", manager_says as "managerSays", worker_phone as "workerPhone", told_on as "toldOn", put_away_on as "putAwayOn", sent_back as "sentBack",
    reported_by as "reportedBy", approved_by as "approvedBy", earlier, tenant, stuck, seen_by as "seenBy",
    case when status = 'scheduled' then (select json_build_object('by', m.channel, 'state', m.state, 'why', m.why) from messages m where m.repair_id = repairs.id and m.about = 'job' and m.name = repairs.worker order by m.created_at desc limit 1) end as sent
    from repairs where deleted_at is null and ${limit('building_id', 'id')} order by number`, only);
  const child = `join repairs r on r.id = x.repair_id where r.deleted_at is null and ${limit('r.building_id', 'r.id')} order by x.created_at, x.id`;
  const notes = await rows<Note & { repairId: string }>(db, `select x.id, x.repair_id as "repairId", x.written_on as "on", x.text, x.written_by as "by" from notes x ${child}`, only);
  const photos = await rows<Omit<Photo, 'url'> & { repairId: string }>(db, `select x.id, x.repair_id as "repairId", x.taken_on as "on", x.after, x.receipt from photos x ${child}`, only);
  const byId = new Map(repairs.map((r) => [r.id, Object.assign(r, { notes: [] as Note[], photos: [] as Photo[] })]));
  for (const { repairId, ...n } of notes) byId.get(repairId)?.notes.push(n);
  for (const { repairId, receipt, ...p } of photos) {
    const r = byId.get(repairId);
    const photo = { ...p, url: `/api/photos/${p.id}` };
    if (receipt) (r!.receipts ??= []).push({ ...photo, receipt });
    else r?.photos.push(photo);
  }
  return repairs;
}

/** Marks can be about a tenant, so nobody outside the office learns that there are any. */
function withoutMarks(unit: Unit): Unit {
  const u = { ...unit };
  delete u.marks;
  return u;
}

/** What a manager may know about records in their own buildings. Tenants, money and office notes stay in the office. */
const forManager = {
  building: (b: Building): Building => ({ ...b, notes: '' }),
  unit: (u: Unit): Unit => ({ ...withoutMarks(u), tenant: '', phone: '', notes: '', rent: null, leaseEndsOn: null, past: [] }),
  repair: (r: Repair): Repair => ({ ...r, receipts: undefined, cost: null, hours: null, workerPhone: '', toldOn: null, putAwayOn: null, sent: undefined, tenant: '', earlier: r.earlier?.map((v) => ({ ...v, cost: null, hours: null })) }),
};

/** What the person who picks the workers may know: passed-on jobs, and how to reach the tenant for those. */
export const forDispatcher = {
  building: (b: Building): Building => ({ ...b, notes: '' }),
  unit: (u: Unit): Unit => ({ ...withoutMarks(u), notes: '', rent: null, leaseEndsOn: null, past: [] }),
  repair: (r: Repair): Repair => ({ ...r, receipts: undefined, tenant: '' }),
  /** Only to look back at: what it was, where, and who did it. */
  closed: (r: Repair): Repair => ({ ...r, receipts: undefined, tenant: '', photos: [], notes: [] }),
};
export const isPassedOn = (status: string) => status === 'scheduled' || status === 'review';

export async function readUpdates(db: Queryable): Promise<InsuranceUpdates | undefined> {
  return (await db.query('select before, people from insurance_updates')).rows[0];
}

export const readWorkers = (db: Queryable, only: Only = {}) =>
  rows<Worker>(db, 'select id, name, phone, email from workers where removed_at is null and $1::text[] is null and ($2::text[] is null or id = any($2)) order by name, id', only);

export async function readRepairFor(db: Queryable, me: User, id: string): Promise<Repair[]> {
  const found = await readRepairs(db, { ids: [id], buildings: me.role === 'manager' ? me.buildingIds : undefined });
  if (me.role === 'dispatcher') return found.filter((r) => isPassedOn(r.status)).map(forDispatcher.repair);
  return me.role === 'office' ? found : found.map(forManager.repair);
}

/** For the office's weekly calls, with who did not pick up. */
export async function readManagers(db: Queryable, users: User[]): Promise<Manager[]> {
  const missed = new Map((await db.query('select id, missed_at from users where missed_at is not null')).rows.map((r) => [r.id, new Date(r.missed_at).toISOString()]));
  return managers(users).map((m) => (missed.has(m.id) ? { ...m, missedAt: missed.get(m.id) } : m));
}

const managers = (list: User[]): Manager[] => list.filter((u) => u.role === 'manager' && u.active).map(({ id, name, phone, buildingIds }) => ({ id, name, phone, buildingIds }));

/** Everything this person may see, and nothing else. */
export async function readAll(db: Queryable, me: User, users: User[]): Promise<Data> {
  if (me.role === 'office') {
    return {
      managers: await readManagers(db, users), buildings: await readBuildings(db), units: await readUnits(db), repairs: await readRepairs(db),
      policies: await readPolicies(db), reminders: await readReminders(db), workers: await readWorkers(db), markKinds: await readMarkKinds(db), updates: await readUpdates(db),
      dispatchers: users.filter((u) => u.role === 'dispatcher' && u.active).map(({ id, name, phone }) => ({ id, name, phone })),
    };
  }
  if (me.role === 'dispatcher') {
    // What the office closed stays in sight for 30 days.
    const jobs = (await db.query("select id, building_id, unit_id, status from repairs where deleted_at is null and (status in ('scheduled', 'review') or (status = 'done' and worker <> '' and done_on >= current_date - 30))")).rows;
    const ids = (field: string, from = jobs) => [...new Set(from.map((j) => j[field]).filter(Boolean))] as string[];
    const open = jobs.filter((j) => isPassedOn(j.status));
    const here = ids('building_id', open);
    const called = ids('unit_id', open);
    return {
      // Whom to call when the tenant's phone is not known.
      managers: managers(users).map((m) => ({ ...m, buildingIds: m.buildingIds.filter((b) => here.includes(b)) })).filter((m) => m.buildingIds.length),
      dispatchers: [], policies: [], reminders: [], workers: await readWorkers(db),
      buildings: (await readBuildings(db, { ids: ids('building_id') })).map(forDispatcher.building),
      units: (await readUnits(db, { ids: ids('unit_id') })).map((u) => forDispatcher.unit(called.includes(u.id) ? u : { ...u, tenant: '', phone: '' })),
      repairs: (await readRepairs(db, { ids: ids('id') })).flatMap((r) => (isPassedOn(r.status) ? [forDispatcher.repair(r)] : r.status === 'done' ? [forDispatcher.closed(r)] : [])),
    };
  }
  const only = { buildings: me.buildingIds };
  return {
    managers: managers([me]),
    buildings: (await readBuildings(db, only)).map(forManager.building),
    units: (await readUnits(db, only)).map(forManager.unit),
    repairs: (await readRepairs(db, only)).map(forManager.repair),
    policies: [],
    reminders: [],
    workers: [],
    dispatchers: [],
  };
}
