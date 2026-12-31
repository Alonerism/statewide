import { randomBytes } from 'node:crypto';
import { fingerprint, startSession } from './auth';
import type { Db } from './db';

type Queryable = Pick<Db, 'query'>;

const JOB_DAYS = 60;

/** Short enough for a text message, and far too long to guess. */
const newToken = () => randomBytes(16).toString('hex');

/** Opens this manager's own page. Earlier links keep working, so sending it twice does no harm. */
export async function createEntryLink(db: Queryable, userId: string, by: string): Promise<string> {
  const token = newToken();
  await db.query('insert into links (token_hash, user_id, created_by) values ($1, $2, $3)', [fingerprint(token), userId, by]);
  return token;
}

/** Signs a manager in. Never someone from the office, whatever the link says. */
export async function enterWithLink(db: Db, token: string): Promise<string | null> {
  const { rows } = await db.query(
    `update links l set last_used = now() from users u
     where l.token_hash = $1 and (l.expires_at is null or l.expires_at > now()) and u.id = l.user_id and u.active and u.role = 'manager' returning u.id`,
    [fingerprint(token)]);
  return rows[0] ? startSession(db, rows[0].id) : null;
}

/** Also signs out every device, because one of them may have come in through the link. */
export async function removeEntry(db: Queryable, userId: string) {
  await db.query('delete from links where user_id = $1', [userId]);
  await db.query('delete from sessions where user_id = $1', [userId]);
}

export async function createJobLink(db: Queryable, repairId: string, by: string): Promise<string> {
  const token = newToken();
  await db.query('delete from links where expires_at < now()');
  await db.query('insert into links (token_hash, repair_id, created_by, expires_at) values ($1, $2, $3, now() + make_interval(days => $4))', [fingerprint(token), repairId, by, JOB_DAYS]);
  return token;
}

export const removeJobLinks = (db: Queryable, repairId: string) => db.query('delete from links where repair_id = $1', [repairId]);

/** The repair that a job link is for, or null when the link no longer works. */
export async function jobFor(db: Queryable, token: string): Promise<{ id: string; status: string } | null> {
  const { rows } = await db.query(
    `update links l set last_used = now() from repairs r
     where l.token_hash = $1 and l.expires_at > now() and r.id = l.repair_id and r.deleted_at is null returning r.id, r.status`,
    [fingerprint(token)]);
  return rows[0] ?? null;
}

/** What the worker sees. No tenant, phone, rent or office notes, because a link is easily passed on. */
export async function readJob(db: Queryable, repairId: string) {
  const { rows } = await db.query(
    `select r.number, r.title, r.details, r.urgent, r.status, b.name as building, b.address, coalesce(u.label, '') as unit, r.scheduled_on as "scheduledOn",
       r.sent_back as "sentBack", r.worker, r.work_done as "workDone", r.cost, r.hours, r.finished_on as "finishedOn"
     from repairs r join buildings b on b.id = r.building_id left join units u on u.id = r.unit_id where r.id = $1`, [repairId]);
  const photos = await db.query('select id, taken_on as "on", after from photos where repair_id = $1 order by created_at, id', [repairId]);
  return { ...rows[0], photos: photos.rows };
}
