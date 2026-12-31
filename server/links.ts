import { randomBytes } from 'node:crypto';
import { fingerprint, startSession } from './auth';
import { transaction, type Db } from './db';
import { person } from './yardi';

type Queryable = Pick<Db, 'query'>;

const JOB_DAYS = 60;
/** An entry link nobody has opened. */
const UNUSED_DAYS = 7;
const HOME_MINUTES = 60;
/** Counted from the last visit. Browsers keep a cookie for 400 days at most. */
const DEVICE_DAYS = 365;

/** Short enough for a text message, and far too long to guess. */
const newToken = () => randomBytes(16).toString('hex');

/** Opens the page of a manager or dispatcher, on one device. A phone that is already in stays in until the new link is opened. */
export async function createEntryLink(db: Queryable, userId: string, by: string): Promise<string> {
  const token = newToken();
  await db.query('delete from links where user_id = $1 and used_at is null', [userId]);
  await db.query('insert into links (token_hash, user_id, created_by, expires_at) values ($1, $2, $3, now() + make_interval(days => $4))', [fingerprint(token), userId, by, UNUSED_DAYS]);
  return token;
}

/** For the icon on the home screen of a phone that is already in. */
export async function createHomeLink(db: Queryable, userId: string): Promise<string> {
  const token = newToken();
  await db.query('delete from links where user_id = $1 and home and used_at is null', [userId]);
  await db.query('insert into links (token_hash, user_id, created_by, home, expires_at) values ($1, $2, $2, true, now() + make_interval(mins => $3))', [fingerprint(token), userId, HOME_MINUTES]);
  return token;
}

export type Entry = { state: 'gone' | 'taken' | 'in' } | { state: 'ready'; name: string } | { state: 'opened'; session: string; days: number };

/**
 * `now` is who this browser is already signed in as. Nothing is used up until `open` is true, which takes a tap, because
 * messaging apps open links by themselves to show a preview.
 */
export const enterWithLink = (db: Db, token: string, now: string | null, open: boolean) => transaction<Entry>(db, null, async (tx) => {
  const { rows } = await tx.query(
    `select l.user_id, l.home, l.used_at is not null as used, coalesce(l.expires_at < now(), false) as old, u.name
     from links l join users u on u.id = l.user_id where l.token_hash = $1 and u.active and u.role <> 'office' for update of l`, [fingerprint(token)]);
  const link = rows[0];
  if (!link) return { state: 'gone' };
  if (link.user_id === now) {
    // Their own phone again. A new link is used up now, so it can't be passed on. The one for the home screen still has to be saved.
    if (!link.home) await tx.query('update links set used_at = coalesce(used_at, now()), last_used = now() where token_hash = $1', [fingerprint(token)]);
    return { state: 'in' };
  }
  if (link.used) return { state: 'taken' };
  if (link.old) return { state: 'gone' };
  if (!open) return { state: 'ready', name: link.name };
  await tx.query('update links set used_at = now(), last_used = now() where token_hash = $1', [fingerprint(token)]);
  // A new phone takes the place of the old one, and a new icon the place of the old icon.
  if (!link.home) await tx.query('delete from links where user_id = $1 and home', [link.user_id]);
  await tx.query('delete from sessions where user_id = $1 and (home or not $2)', [link.user_id, link.home]);
  return { state: 'opened', session: await startSession(tx, link.user_id, DEVICE_DAYS, link.home), days: DEVICE_DAYS };
});

/** Also signs out every device, because one of them may have come in through the link. */
export async function removeEntry(db: Queryable, userId: string) {
  await db.query('delete from links where user_id = $1', [userId]);
  await db.query('delete from sessions where user_id = $1', [userId]);
}

export async function createJobLink(db: Queryable, repair: { id: string; worker: string; worker_phone: string }, by: string): Promise<string> {
  const token = newToken();
  await db.query('delete from links where repair_id is not null and expires_at < now()');
  await db.query('insert into links (token_hash, repair_id, created_by, worker, worker_phone, expires_at) values ($1, $2, $3, $4, $5, now() + make_interval(days => $6))',
    [fingerprint(token), repair.id, by, repair.worker, repair.worker_phone, JOB_DAYS]);
  return token;
}

export const removeJobLinks = (db: Queryable, repairId: string) => db.query('delete from links where repair_id = $1', [repairId]);

const digits = (phone: string) => phone.replace(/\D/g, '').slice(-10);
/** Forgiving, because names get corrected: Luis and Luis Ortiz are one worker, and so is anyone with the same number. */
function sameWorker(a: { name: string; phone: string }, b: { name: string; phone: string }): boolean {
  if (!a.name || !b.name || person(a.name, b.name) !== 'other') return true;
  if (digits(a.phone) && digits(a.phone) === digits(b.phone)) return true;
  const words = (name: string) => name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
  return words(a.name).some((w) => words(b.name).includes(w));
}

/** The repair that a job link is for, or null when the link no longer works or the job went to another worker. */
export async function jobFor(db: Queryable, token: string): Promise<{ id: string; status: string } | null> {
  const { rows } = await db.query(
    `update links l set last_used = now() from repairs r
     where l.token_hash = $1 and l.expires_at > now() and r.id = l.repair_id and r.deleted_at is null returning r.id, r.status, r.worker, r.worker_phone, l.worker as made_for, l.worker_phone as made_phone`,
    [fingerprint(token)]);
  const r = rows[0];
  return r && sameWorker({ name: r.made_for, phone: r.made_phone }, { name: r.worker, phone: r.worker_phone }) ? r : null;
}

/** What the worker sees. No tenant, phone, rent, receipts or office notes, because a link is easily passed on. */
export async function readJob(db: Queryable, repairId: string) {
  const { rows } = await db.query(
    `select r.number, r.title, r.details, r.urgent, r.status, b.name as building, b.address, coalesce(u.label, '') as unit, r.scheduled_on as "scheduledOn",
       r.sent_back as "sentBack", r.stuck, r.worker, r.work_done as "workDone", r.cost, r.hours, r.finished_on as "finishedOn",
       (select count(*)::int from photos p where p.repair_id = r.id and p.receipt) as "receiptsSent"
     from repairs r join buildings b on b.id = r.building_id left join units u on u.id = r.unit_id where r.id = $1`, [repairId]);
  const photos = await db.query('select id, taken_on as "on", after from photos where repair_id = $1 and not receipt order by created_at, id', [repairId]);
  return { ...rows[0], photos: photos.rows };
}
