import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { etag } from 'hono/etag';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Data, User } from '../src/data/types';
import { choosePassword, fingerprint, createPasswordLink, Limiter, listUsers, PASSWORD_MIN, sessionFor, signIn, signOut } from './auth';
import { forDispatcher, isPassedOn, readAll, readBuildings, readManagers, readMarkKinds, readPolicies, readReminders, readRepairFor, readRepairs, readUnits, readUpdates, readWorkers } from './data';
import { createEntryLink, createHomeLink, createJobLink, enterWithLink, jobFor, readJob, removeEntry, removeJobLinks } from './links';
import { transaction, type Db, type Tx } from './db';
import { fileType, type FileStore } from './files';
import { addHelper, type Helper } from './helper';
import { addImports, addIncoming } from './imports';
import { addSending, createSender, type Sender } from './sending';
import { archiveWork, keepOthers, rememberTenant } from './keep';

export interface Settings {
  db: Db;
  files: FileStore;
  /** The address people open, such as https://statewide.example. Decides if cookies need HTTPS. */
  publicUrl: string;
  /** The visitor's address, for slowing down password guessing. */
  addressOf?: (c: Context) => string;
  /** Claude, when the server has a key for it. */
  helper?: Helper;
  /** Sends texts and emails. Made by main.ts, which also runs its daily work. */
  sender?: Sender;
}

export type Env = { Variables: {
  /** Whose rights count. The id and name are always those of the person really signed in, so changes are recorded under them. */
  me: User;
  /** Set while the owner looks at StateWide as this person. */
  seen?: User;
} };

const MAX_FILE = 10 * 1024 * 1024;
const MAX_PHOTOS_PER_REPAIR = 60;
const CLOSED = 'The office already closed this job. Call the office if something is still wrong.';
const OWNER_ONLY = 'Only the owner can change the owner\u2019s account.';
const NO_ENTRY = 'People in the office sign in with a password.';
const COOKIE = 'statewide_session';

const id = z.string().regex(/^[A-Za-z0-9-]{1,40}$/);
/** What the person saw before they changed it, so that someone else's change in the meantime is noticed. See keep.ts. */
const was = z.record(z.string(), z.unknown()).optional();
/** A mistyped year, such as 0202, would file a repair where nobody finds it. */
const day = z.iso.date().refine((d) => d >= '1950-01-01' && d < '2100-01-01', 'Check the year.');
/** What one repair can cost or take. More than this is a slip of the finger. */
const repairCost = z.number().min(0).max(1_000_000, 'Check the cost. It is over $1,000,000.').nullable();
const phoneNumber = z.string().trim().max(200).refine((p) => !p || p.replace(/\D/g, '').length >= 7, 'Check the phone number.');
const line = z.string().trim().max(200);
const needed = line.min(1);
const text = z.string().trim().max(10_000);
const amount = z.number().min(0).max(9_999_999_999).nullable();
const hours = z.number().min(0).max(1_000, 'Check the hours.').nullable();
const status = z.enum(['new', 'scheduled', 'review', 'done']);

const buildingBody = z.object({
  code: line, name: needed, address: line, notes: text, color: z.number().int().min(0).max(10_000),
  units: z.array(z.object({ id, label: z.string().trim().min(1).max(30) })).max(2000), was,
});
const unitBody = z.object({ tenant: line, phone: line, notes: text, rent: amount.refine((n) => n === null || n < 1e8), leaseEndsOn: day.nullable(), was });
const repairBody = z.object({
  id, buildingId: id, unitId: id.nullable(), title: needed, details: text, urgent: z.boolean(), type: z.enum(['', 'water', 'heat', 'power', 'appliance', 'door', 'shell', 'other']).optional(), status, worker: line,
  scheduledOn: day.nullable(), reportedOn: day, doneOn: day.nullable(), workDone: text, cost: repairCost,
  hours: hours.optional(), finishedOn: day.nullable().optional(), workerPhone: line.optional(), toldOn: day.nullable().optional(), putAwayOn: day.nullable().optional(),
});
const repairChange = repairBody.omit({ id: true, reportedOn: true }).extend({ was }).partial();
/** What the person who picks the workers may change. Anything else is refused, not ignored. */
const jobChange = z.strictObject({
  worker: line, workerPhone: line, scheduledOn: day.nullable(), toldOn: day.nullable(), putAwayOn: day.nullable(), status: z.enum(['scheduled', 'review']),
  workDone: text, cost: repairCost, hours, finishedOn: day.nullable(), sentBack: z.literal(''), managerSays: z.literal(''), was,
}).partial();
const workerBody = z.object({ name: needed, phone: phoneNumber, email: z.union([z.literal(''), z.email().max(200)], 'Check the email address.') });
const policyBody = z.object({
  buildingId: id, kind: needed, company: needed, policyNumber: line, contact: line, premium: amount, limit: amount, deductible: amount,
  startsOn: day, endsOn: day, renewedById: id.nullable(), renews: id.optional(),
  renewalStartedOn: day.nullable(), closedOn: day.nullable(), notes: text, files: z.array(id).max(200), was,
  insured: line.optional(), lender: line.optional(), covers: z.array(z.object({ name: needed, amount, covered: z.boolean(), more: line.optional() })).max(60).optional(),
  caveats: z.array(z.string().trim().min(1).max(500)).max(40).optional(),
}).refine((p) => p.endsOn >= p.startsOn, 'The policy ends before it starts.');
const updatesBody = z.object({
  before: z.array(z.number().int().min(1).max(365)).max(10),
  people: z.array(z.object({ id, name: needed, email: z.union([z.literal(''), z.email().max(200)], 'Check the email address.'), phone: line, by: z.enum(['email', 'text', 'both']) })
    .refine((p) => (p.by === 'text' || p.email) && (p.by === 'email' || p.phone), 'Someone has no email address or phone number for the way you picked.')).max(50),
});
const reminderBody = z.object({
  buildingId: id, title: needed, dueOn: day, everyMonths: z.number().int().min(1).max(600).nullable(), doneOn: z.array(day).max(1000), closed: z.boolean(), was,
});
const jobReport = z.object({ workDone: text.min(1), cost: repairCost, hours, worker: line, on: day, knew: status.optional() });
const userBody = z.object({ name: needed, email: z.union([z.literal(''), z.email().max(200)], 'Check the email address.'), phone: line.optional(), role: z.enum(['office', 'manager', 'dispatcher']), buildingIds: z.array(id).max(1000), active: z.boolean(), opensOn: z.enum(['home', 'check']).optional() })
  .refine((u) => u.email || u.role !== 'office', 'Someone in the office needs an email.');

export const stop = (code: 400 | 401 | 403 | 404 | 409 | 413 | 429, message: string) => new HTTPException(code, { message });

export async function body<T>(c: Context, shape: z.ZodType<T>): Promise<T> {
  const parsed = shape.safeParse(await c.req.json().catch(() => null));
  if (parsed.success) return parsed.data;
  const first = parsed.error.issues[0];
  throw stop(400, first?.code === 'custom' || first?.code === 'invalid_union' || first?.code === 'invalid_format' && first.format === 'email' ? first.message : `Something in the form is not right${first?.path.length ? ` (${first.path.join(' ')})` : ''}.`);
}

export function key(c: Context, name = 'id'): string {
  const parsed = id.safeParse(c.req.param(name));
  if (!parsed.success) throw stop(404, 'Not found.');
  return parsed.data;
}

/** Problems that Postgres catches, in words a person can act on. */
function explain(e: unknown): HTTPException | null {
  const { code, constraint } = e as { code?: string; constraint?: string };
  if (code === '23505') return stop(409, constraint === 'users_email' ? 'Someone already uses that email.' : 'That was already saved by someone else.');
  if (code === '23503') return stop(409, 'It belongs to something that no longer exists.');
  if (code === '23514') return stop(400, 'Those details do not fit together.');
  return null;
}

export function createApp({ db, files, publicUrl, addressOf = () => '', helper, sender = createSender({ db, publicUrl, key: randomBytes(32) }) }: Settings) {
  const app = new Hono<Env>();
  const secure = publicUrl.startsWith('https:');
  const cookie = { httpOnly: true, sameSite: 'Strict', secure, path: '/', maxAge: 30 * 86_400 } as const;

  app.use(secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"], fontSrc: ["'self'", 'data:'],
      objectSrc: ["'none'"], baseUri: ["'none'"], frameAncestors: ["'none'"], formAction: ["'self'"],
    },
    referrerPolicy: 'no-referrer',
    strictTransportSecurity: secure ? 'max-age=31536000' : false,
  }));
  app.onError((e, c) => {
    const known = e instanceof HTTPException ? e : explain(e);
    if (!known) console.error(`${c.req.method} ${c.req.path}`, e);
    return c.json({ error: known?.message || 'Something went wrong on the server.' }, known?.status ?? 500);
  });

  const api = new Hono<Env>();
  api.use(async (c, next) => {
    // Browsers don't let other sites send this header, so a page elsewhere can't act as the signed-in person.
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && !c.req.header('x-statewide')) throw stop(403, 'Not allowed from here.');
    await next();
    if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
  });
  const limited = (maxSize: number) => bodyLimit({ maxSize, onError: () => { throw stop(413, 'That file is too large. The most is 10 MB.'); } });
  const forFiles = limited(MAX_FILE);
  const forForms = limited(1024 * 1024);
  api.use((c, next) => (/\/(photos|files)\/|^\/api\/(incoming|imports)$/.test(c.req.path) ? forFiles : forForms)(c, next));

  api.get('/health', async (c) => {
    await db.query('select 1');
    return c.json({ ok: true });
  });

  // Signing in

  const perPerson = new Limiter(10);
  const perAddress = new Limiter(60);

  api.post('/session', async (c) => {
    const { email, password } = await body(c, z.object({ email: z.string().max(200), password: z.string().max(500) }));
    const where = addressOf(c);
    const who = `${where} ${email.trim().toLowerCase()}`;
    if (perPerson.blocked(who) || perAddress.blocked(where)) throw stop(429, 'Too many tries. Wait 15 minutes, or ask the office for a new link.');
    const token = await signIn(db, email, password);
    if (!token) {
      perPerson.fail(who);
      perAddress.fail(where);
      throw stop(401, 'That email and password do not match.');
    }
    perPerson.clear(who);
    setCookie(c, COOKIE, token, cookie);
    return c.json({ ok: true });
  });

  api.post('/password', async (c) => {
    const { token, password } = await body(c, z.object({ token: z.string().max(100), password: z.string().max(500) }));
    const where = addressOf(c);
    if (perAddress.blocked(where)) throw stop(429, 'Too many tries. Wait 15 minutes.');
    if (password.length < PASSWORD_MIN) throw stop(400, `Use at least ${PASSWORD_MIN} characters.`);
    const session = await choosePassword(db, token, password);
    if (!session) {
      perAddress.fail(where);
      throw stop(400, 'This link has expired or was already used. Ask the office for a new one.');
    }
    setCookie(c, COOKIE, session, cookie);
    return c.json({ ok: true });
  });

  /** A personal link, which belongs to the first device that opens it. Without `open` this only says what would happen. */
  api.post('/session/link', async (c) => {
    const { token, open } = await body(c, z.object({ token: z.string().max(100), open: z.boolean() }));
    const cookieNow = getCookie(c, COOKIE);
    const now = cookieNow ? (await sessionFor(db, cookieNow))?.user : null;
    if (now?.role === 'office') throw stop(409, 'You are signed in as the office. Sign out first to open someone else\u2019s link.');
    const entry = await enterWithLink(db, token, now?.id ?? null, open);
    if (entry.state === 'gone') throw stop(401, 'This link no longer works. Ask the office for a new one.');
    if (entry.state === 'taken') throw stop(401, 'This link was already opened on another phone, or in another app on this one. Ask the office for a new one.');
    if (entry.state === 'ready') return c.json({ state: 'ready', name: entry.name });
    if (entry.state === 'opened') setCookie(c, COOKIE, entry.session, { ...cookie, maxAge: entry.days * 86_400 });
    return c.json({ state: 'in' });
  });

  api.delete('/session', async (c) => {
    const token = getCookie(c, COOKIE);
    if (token) await signOut(db, token);
    deleteCookie(c, COOKIE, { path: '/', secure });
    return c.json({ ok: true });
  });

  addIncoming(api, db);

  // A worker's link, which opens one repair and nothing else

  async function job(c: Context<Env>) {
    const found = await jobFor(db, c.req.header('x-job') ?? '');
    if (!found) throw stop(401, 'This link no longer works. Ask the office for a new one.');
    if (found.status === 'done') throw stop(409, CLOSED);
    return found.id;
  }
  /** Locks the repair, and looks again in case the office closed it a moment ago. */
  async function openJob(tx: Tx, repairId: string) {
    const { rows } = await tx.query("select status <> 'done' as open from repairs where id = $1 and deleted_at is null for update", [repairId]);
    if (!rows[0]?.open) throw stop(409, CLOSED);
  }

  api.get('/job', async (c) => c.json(await readJob(db, await job(c))));

  api.get('/job/photos/:photo', async (c) => {
    const { rows } = await db.query('select file_key, content_type from photos where repair_id = $1 and id = $2 and not receipt', [await job(c), key(c, 'photo')]);
    if (!rows[0]) throw stop(404, 'Not found.');
    return sendFile(c, rows[0]);
  });

  api.put('/job/photos/:photo', async (c) => {
    const repairId = await job(c);
    await keepPhoto(c, repairId, (tx) => openJob(tx, repairId));
    return c.json(await readJob(db, repairId));
  });

  api.post('/job/report', async (c) => {
    const repairId = await job(c);
    const r = await body(c, jobReport);
    await transaction(db, null, async (tx) => {
      await openJob(tx, repairId);
      // The office may have written it down from a phone call while this page was open. Blanks here don't wipe that.
      await tx.query(
        `update repairs set status = 'review', work_done = $2, cost = case when $7 then coalesce($3, cost) else $3 end, hours = case when $7 then coalesce($4, hours) else $4 end, worker = case when $5 = '' then worker else $5 end,
           worker_phone = case when $5 in ('', worker) then worker_phone else '' end, finished_on = $6,
           stuck = '', sent_back = '', manager_says = '' where id = $1`, [repairId, r.workDone, r.cost, r.hours, r.worker, r.on, r.knew !== undefined && r.knew !== 'review']);
      if (r.worker) await tx.query('update links set worker = $2, worker_phone = $3 where token_hash = $1', [fingerprint(c.req.header('x-job') ?? ''), r.worker, '']);
    });
    return c.json(await readJob(db, repairId));
  });

  /** A part is missing, or nobody was home. The job stays open, and the office and the dispatcher see why. */
  api.post('/job/stuck', async (c) => {
    const repairId = await job(c);
    const { reason, on, note } = await body(c, z.object({ reason: text.min(1), on: day, note: id }));
    await transaction(db, null, async (tx) => {
      await openJob(tx, repairId);
      const { rows } = await tx.query("update repairs set stuck = $2 where id = $1 and status <> 'review' returning worker", [repairId, reason]);
      if (!rows[0]) throw stop(409, 'You already reported this job as finished. Call the office if that is wrong.');
      await tx.query('insert into notes (id, repair_id, written_on, text, written_by) values ($1, $2, $3, $4, $5) on conflict (id) do nothing',
        [note, repairId, on, `Not finished yet: ${reason}`, rows[0].worker || 'Worker']);
    });
    return c.json(await readJob(db, repairId));
  });

  // Everything below needs someone signed in.

  api.use(async (c, next) => {
    const token = getCookie(c, COOKIE);
    const found = token ? await sessionFor(db, token) : null;
    if (!token || !found) throw stop(401, 'Please sign in.');
    if (found.renew) setCookie(c, COOKIE, token, { ...cookie, maxAge: found.renew * 86_400 });
    c.set('me', found.user);
    const as = c.req.header('x-view-as');
    if (as && as !== found.user.id) {
      if (!found.user.owner) throw stop(403, 'Only the owner can switch between views.');
      const [seen] = await listUsers(db, as.slice(0, 40));
      if (!seen?.active) throw stop(404, 'That person can not sign in any more.');
      c.set('seen', seen);
      c.set('me', { ...seen, owner: false, id: found.user.id, name: found.user.name });
    }
    await next();
  });

  api.get('/data', compress(), etag({ weak: true }), async (c) => {
    const seen = c.get('seen');
    const me = seen ?? c.get('me');
    const everyone = me.role === 'manager' && !seen ? [] : await listUsers(db);
    const users = seen || me.role === 'office' ? everyone : [];
    c.header('cache-control', 'private, no-cache');
    c.header('vary', 'x-view-as', { append: true });
    const viewedBy = seen ? { id: c.get('me').id, name: c.get('me').name } : null;
    const data = await readAll(db, me, everyone);
    if (me.role !== 'manager') data.sending = await sender.summary();
    return c.json({ me, viewedBy, users, data });
  });

  const canSee = (me: User, buildingId: string) => me.role !== 'manager' || me.buildingIds.includes(buildingId);

  /** Locks the repair until the change is saved. Someone else's building looks the same as no repair at all. */
  async function repairFor(tx: Tx, me: User, repairId: string) {
    const { rows } = await tx.query('select * from repairs where id = $1 and deleted_at is null for update', [repairId]);
    if (!rows[0] || !canSee(me, rows[0].building_id) || (me.role === 'dispatcher' && !isPassedOn(rows[0].status))) throw stop(404, 'That repair is no longer there.');
    if (me.role === 'manager' && rows[0].status === 'done') throw stop(403, 'The office already closed this repair.');
    return rows[0];
  }

  const change = <T>(c: Context<Env>, work: (tx: Tx) => Promise<T>) => transaction(db, c.get('me')?.id ?? null, work);
  const send = (c: Context, saved: Partial<Data> & { users?: User[] }) => c.json(saved);
  const sendRepair = async (c: Context<Env>, repairId: string) => send(c, { repairs: await readRepairFor(db, c.get('me'), repairId) });

  /** Stores the file sent, then records it. If the record isn't made, the file goes too. */
  async function keepFile(c: Context<Env>, types: string[], wrongType: string,
    record: (tx: Tx, file: { key: string; type: string; bytes: number }) => Promise<{ rowCount: number | null }>) {
    const content = new Uint8Array(await c.req.arrayBuffer());
    const kind = fileType(content);
    if (!kind || !types.some((t) => kind.type.startsWith(t))) throw stop(400, wrongType);
    const name = randomBytes(16).toString('hex');
    const fileKey = `${name.slice(0, 2)}/${name}.${kind.ext}`;
    await files.put(fileKey, content);
    let kept: boolean;
    try {
      kept = (await change(c, (tx) => record(tx, { key: fileKey, type: kind.type, bytes: content.length }))).rowCount === 1;
    } catch (e) {
      // When the database went away in the middle it may have saved the record. Better a file too many than a photo that is gone.
      if (e instanceof HTTPException || explain(e)) await files.remove(fileKey);
      throw e;
    }
    if (!kept) await files.remove(fileKey);
  }

  /** `check` stops when this repair can't take photos from this person. */
  async function keepPhoto(c: Context<Env>, repairId: string, check: (tx: Tx) => Promise<unknown>) {
    const photoId = key(c, 'photo');
    const on = day.safeParse(c.req.query('on'));
    if (!on.success) throw stop(400, 'The photo has no date.');
    const receipt = c.req.query('receipt') === '1';
    if (receipt && c.get('me')?.role === 'manager') throw stop(403, 'Only the worker or the office can add a receipt.');
    await change(c, check);
    await keepFile(c, ['image/'], 'That file is not a JPEG, PNG or WebP photo.', async (tx, file) => {
      await check(tx);
      const { rows } = await tx.query('select count(*)::int as n from photos where repair_id = $1', [repairId]);
      if (rows[0].n >= MAX_PHOTOS_PER_REPAIR) throw stop(400, `A repair can hold ${MAX_PHOTOS_PER_REPAIR} photos.`);
      return tx.query(
        `insert into photos (id, repair_id, taken_on, after, file_key, content_type, bytes, user_id, receipt) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (id) do nothing`,
        [photoId, repairId, on.data, !receipt && c.req.query('after') === '1', file.key, file.type, file.bytes, c.get('me')?.id ?? null, receipt]);
    });
  }

  async function sendFile(c: Context, row: { file_key: string; content_type: string }) {
    const content = await files.get(row.file_key);
    if (!content) throw stop(404, 'The file is missing.');
    return c.body(content, 200, { 'content-type': row.content_type, 'cache-control': 'private, max-age=86400' });
  }

  // What people outside the office can do too

  const noDispatcher = (me: User) => { if (me.role === 'dispatcher') throw stop(403, 'Only managers and the office can do that.'); };
  const noManager = (me: User) => { if (me.role === 'manager') throw stop(403, 'Only the office can do that.'); };

  api.put('/me/language', async (c) => {
    const { language } = await body(c, z.object({ language: z.enum(['en', 'es']) }));
    await change(c, (tx) => tx.query('update users set language = $2 where id = $1', [c.get('me').id, language]));
    return send(c, {});
  });

  api.post('/repairs', async (c) => {
    const me = c.get('me');
    noDispatcher(me);
    const sent = await body(c, repairBody);
    if (!canSee(me, sent.buildingId)) throw stop(403, 'That building is not one of yours.');
    // A manager reports a problem. Everything else about a repair is the office's to fill in.
    const r = me.role === 'office' ? sent : { ...sent, type: '' as const, status: 'new' as const, worker: '', scheduledOn: null, doneOn: null, workDone: '', cost: null, hours: null, finishedOn: null, workerPhone: '', toldOn: null };
    const doneOn = r.status === 'done' ? r.doneOn ?? r.reportedOn : null;
    await change(c, async (tx) => {
      const { rows } = await tx.query('select reported_by_id, deleted_at, status, worker from repairs where id = $1 for update', [r.id]);
      if (rows[0]) {
        // The same request again, after the first answer got lost on the way.
        if (rows[0].reported_by_id !== me.id || rows[0].deleted_at) throw stop(409, 'That was already saved by someone else.');
        // They may have corrected it before sending it again. Once the office has passed it on, it stays as it is.
        if (rows[0].status === r.status && (r.status !== 'new' || !rows[0].worker))
          await tx.query(
            `update repairs set building_id = $2, unit_id = $3, title = $4, details = $5, urgent = $6, work_done = $7, cost = $8, done_on = $9,
               tenant = case when unit_id is not distinct from $3 then tenant else coalesce((select tenant from units where id = $3), '') end where id = $1`,
            [r.id, r.buildingId, r.unitId, r.title, r.details, r.urgent, r.workDone, r.cost, doneOn]);
        return;
      }
      await tx.query(
        `insert into repairs (id, building_id, unit_id, title, details, urgent, status, worker, scheduled_on, reported_on, done_on, work_done, cost,
           reported_by, reported_by_id, approved_by, approved_by_id, type, hours, finished_on, worker_phone, told_on, seen_by, tenant)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23,
           case when $7 = 'done' then '' else coalesce((select tenant from units where id = $3), '') end)`,
        [r.id, r.buildingId, r.unitId, r.title, r.details, r.urgent, r.status, r.worker, r.scheduledOn, r.reportedOn, doneOn, r.workDone, r.cost,
          me.name, me.id, doneOn ? me.name : '', doneOn ? me.id : null, r.type ?? '', r.hours ?? null, r.finishedOn ?? null, r.workerPhone ?? '', r.toldOn ?? null, me.role === 'office' ? me.name : ''],
      );
    });
    return sendRepair(c, r.id);
  });

  api.put('/repairs/:id/notes/:note', async (c) => {
    const me = c.get('me');
    const repairId = key(c);
    const n = await body(c, z.object({ on: day, text: text.min(1) }));
    await change(c, async (tx) => {
      await repairFor(tx, me, repairId);
      await tx.query('insert into notes (id, repair_id, written_on, text, written_by, user_id) values ($1, $2, $3, $4, $5, $6) on conflict (id) do nothing',
        [key(c, 'note'), repairId, n.on, n.text, me.name, me.id]);
    });
    return sendRepair(c, repairId);
  });

  api.put('/repairs/:id/photos/:photo', async (c) => {
    const me = c.get('me');
    const repairId = key(c);
    await keepPhoto(c, repairId, (tx) => repairFor(tx, me, repairId));
    return sendRepair(c, repairId);
  });

  api.get('/photos/:id', async (c) => {
    const { rows } = await db.query(
      'select p.file_key, p.content_type, r.building_id, r.status, p.receipt from photos p join repairs r on r.id = p.repair_id where p.id = $1 and r.deleted_at is null', [key(c)]);
    const me = c.get('me');
    if (!rows[0] || !canSee(me, rows[0].building_id) || (me.role === 'dispatcher' && !isPassedOn(rows[0].status)) || (rows[0].receipt && me.role !== 'office')) throw stop(404, 'Not found.');
    return sendFile(c, rows[0]);
  });

  /** Whether finished work really is finished, for the office's weekly check. */
  api.put('/repairs/:id/manager-says', async (c) => {
    const repairId = key(c);
    noDispatcher(c.get('me'));
    const { says } = await body(c, z.object({ says: z.enum(['', 'yes', 'no']) }));
    await change(c, async (tx) => {
      const r = await repairFor(tx, c.get('me'), repairId);
      if (r.status !== 'review') throw stop(409, 'This work is not reported as finished.');
      await tx.query('update repairs set manager_says = $2 where id = $1', [repairId, says]);
    });
    return sendRepair(c, repairId);
  });

  async function onlyJob(c: Context<Env>) {
    const parsed = jobChange.safeParse(await c.req.json().catch(() => null));
    if (parsed.success) return parsed.data;
    throw parsed.error.issues.some((i) => i.code === 'unrecognized_keys' || i.path[0] === 'status') ? stop(403, 'Only the office can change that.') : stop(400, 'Something in the form is not right.');
  }

  api.patch('/repairs/:id', async (c) => {
    const me = c.get('me');
    const repairId = key(c);
    noManager(me);
    const { was: seen, ...sent }: z.infer<typeof repairChange> = me.role === 'dispatcher' ? await onlyJob(c) : await body(c, repairChange);
    await change(c, async (tx) => {
      const r = await repairFor(tx, me, repairId);
      const [now] = await readRepairs(tx, { ids: [repairId] });
      const late = sent.status === 'scheduled' && r.status === 'review';
      keepOthers(now, sent, seen, late ? ['status', 'toldOn', 'putAwayOn'] : ['toldOn', 'putAwayOn', 'managerSays', 'finishedOn']);
      const has = <K extends keyof typeof sent>(k: K, now: unknown) => (sent[k] === undefined ? now : sent[k]);
      // The worker can report before the office marks the job as passed on. That must not undo the report.
      const next = late ? 'review' : has('status', r.status);
      const last = now.earlier?.[now.earlier.length - 1];
      // Sent back by mistake: the same report returns, so it is no earlier visit any more.
      if (r.status === 'new' && next === 'review' && last && last.workDone === sent.workDone && last.worker === sent.worker && last.cost === sent.cost && last.hours === sent.hours)
        await tx.query('update repairs set earlier = earlier - (-1) where id = $1', [repairId]);
      if (r.status === 'done' && (next === 'new' || next === 'scheduled')) {
        // Opened again. What was done so far moves to the earlier visits, so the next report can't replace it.
        await archiveWork(tx, repairId, '');
        Object.assign(r, { work_done: '', cost: null, hours: null, finished_on: null, worker: '', worker_phone: '', told_on: null });
      }
      const done = next === 'done';
      const newlyDone = done && r.status !== 'done';
      const doneOn = done ? has('doneOn', r.done_on) : null;
      if (done && !doneOn) throw stop(400, 'Say which day it was done.');
      await tx.query(
        `update repairs set title = $2, details = $3, urgent = $4, status = $5, worker = $6, scheduled_on = $7, done_on = $8, work_done = $9, cost = $10,
           approved_by = $11, approved_by_id = $12, type = $13, sent_back = case when $5 in ('review', 'done') then '' else sent_back end,
           manager_says = case when $5 in ('review', 'done') then manager_says else '' end, hours = $14, finished_on = $15,
           worker_phone = $16, told_on = case when $5 = 'new' then null else $17::date end, building_id = $18, unit_id = $19, put_away_on = $20,
           stuck = case when $5 = 'scheduled' and $6 = worker and $7::date is not distinct from scheduled_on then stuck else '' end,
           tenant = case when unit_id is not distinct from $19 then tenant else coalesce((select tenant from units where id = $19), '') end where id = $1`,
        [repairId, has('title', r.title), has('details', r.details), has('urgent', r.urgent), next, has('worker', r.worker), has('scheduledOn', r.scheduled_on), doneOn,
          has('workDone', r.work_done), has('cost', r.cost), newlyDone ? me.name : done ? r.approved_by : '', newlyDone ? me.id : done ? r.approved_by_id : null, has('type', r.type), has('hours', r.hours), has('finishedOn', r.finished_on),
          sent.workerPhone ?? (has('worker', r.worker) === r.worker ? r.worker_phone : ''), sent.toldOn === undefined && has('worker', r.worker) !== r.worker ? null : has('toldOn', r.told_on),
          // Sent in for the wrong place. Another building without an apartment means the whole building.
          has('buildingId', r.building_id), sent.unitId === undefined ? (has('buildingId', r.building_id) === r.building_id ? r.unit_id : null) : sent.unitId,
          // A new step or another worker brings back a job that was put away.
          sent.putAwayOn === undefined && (next !== r.status || has('worker', r.worker) !== r.worker) ? null : has('putAwayOn', r.put_away_on)]);
      // Whoever marks it as urgent has seen it.
      if (sent.urgent && me.role === 'office') await tx.query("update repairs set seen_by = $2 where id = $1 and seen_by = ''", [repairId, me.name]);
    });
    return sendRepair(c, repairId);
  });

  const linkTo = (kind: 'm' | 'job', token: string) => ({ url: `${publicUrl.replace(/\/+$/, '')}/#${kind}-${token}` });

  /** For the worker. Made again each time the office copies the message, and the earlier ones keep working. */
  api.post('/repairs/:id/link', async (c) => {
    noManager(c.get('me'));
    const repairId = key(c);
    const token = await change(c, async (tx) => {
      const r = await repairFor(tx, c.get('me'), repairId);
      if (r.status === 'done') throw stop(409, 'This repair is already closed.');
      return createJobLink(tx, r, c.get('me').id);
    });
    return c.json(linkTo('job', token));
  });

  /** StateWide sends the job itself. The id comes from the page, so asking again after a lost connection doesn't send it twice. */
  api.post('/repairs/:id/send', async (c) => {
    const me = c.get('me');
    noManager(me);
    const repairId = key(c);
    const m = await body(c, z.object({ id, by: z.enum(['text', 'email']), language: z.enum(['en', 'es']) }));
    await sender.room(repairId);
    const token = await change(c, async (tx) => {
      const r = await repairFor(tx, me, repairId);
      if (r.status !== 'scheduled') throw stop(409, r.status === 'new' ? 'Send this request on first.' : 'This job is already finished.');
      if (!r.worker) throw stop(400, 'Pick a worker first.');
      return createJobLink(tx, r, me.id);
    });
    await sender.sendJob({ id: m.id, repairId, channel: m.by, language: m.language, link: linkTo('job', token).url, me });
    return sendRepair(c, repairId);
  });

  api.delete('/repairs/:id/link', async (c) => {
    noManager(c.get('me'));
    await change(c, async (tx) => {
      await repairFor(tx, c.get('me'), key(c));
      await removeJobLinks(tx, key(c));
    });
    return send(c, {});
  });

  /** A corrected name or number also reaches the jobs that this worker still has. Finished repairs keep what they were given. */
  api.put('/workers/:id', async (c) => {
    noManager(c.get('me'));
    const workerId = key(c);
    const w = await body(c, workerBody);
    await change(c, async (tx) => {
      const { rows } = await tx.query('select name, phone from workers where id = $1 and removed_at is null for update', [workerId]);
      if (rows[0])
        await tx.query("update repairs set worker = $3, worker_phone = $4 where status in ('new', 'scheduled') and deleted_at is null and worker = $1 and worker_phone in ('', $2)", [rows[0].name, rows[0].phone, w.name, w.phone]);
      await tx.query(
      'insert into workers (id, name, phone, email) values ($1, $2, $3, $4) on conflict (id) do update set name = $2, phone = $3, email = $4, removed_at = null', [workerId, w.name, w.phone, w.email]);
      // The links of those jobs were made for the same person.
      if (rows[0]) await tx.query('update links set worker = $3, worker_phone = $4 where worker = $1 and worker_phone in (\'\', $2)', [rows[0].name, rows[0].phone, w.name, w.phone]);
    });
    const mine = await db.query("select id from repairs where status in ('new', 'scheduled') and deleted_at is null and worker = $1", [w.name]);
    const repairs = await readRepairs(db, { ids: mine.rows.map((r) => r.id) });
    return send(c, { workers: await readWorkers(db, { ids: [workerId] }), repairs: repairs.filter((r) => c.get('me').role === 'office' || isPassedOn(r.status)).map((r) => (c.get('me').role === 'office' ? r : forDispatcher.repair(r))) });
  });

  api.delete('/workers/:id', async (c) => {
    noManager(c.get('me'));
    await change(c, (tx) => tx.query('update workers set removed_at = now() where id = $1 and removed_at is null', [key(c)]));
    return send(c, {});
  });

  /** Another way in for a phone that is already in: the icon on an iPhone's home screen doesn't share the browser's sign-in. */
  api.post('/session/home-link', async (c) => {
    const me = c.get('me');
    if (me.role === 'office' || c.get('seen')) throw stop(403, 'This is only for personal links.');
    return c.json(linkTo('m', await change(c, (tx) => createHomeLink(tx, me.id))));
  });

  /** A manager takes back their own request. Once the office passed it on, only the office can stop it. */
  api.post('/repairs/:id/cancel', async (c) => {
    const me = c.get('me');
    const repairId = key(c);
    noDispatcher(me);
    await change(c, async (tx) => {
      const { rows } = await tx.query('select reported_by_id, building_id, status, sent_back, earlier, deleted_at from repairs where id = $1 for update', [repairId]);
      const r = rows[0];
      if (!r || !canSee(me, r.building_id) || r.reported_by_id !== me.id) throw stop(404, 'That request is not one of yours.');
      if (r.deleted_at) return;
      if (r.status !== 'new' || r.sent_back || r.earlier.length) throw stop(409, 'The office is already working on this. Call them to cancel it.');
      await tx.query('update repairs set deleted_at = now() where id = $1', [repairId]);
    });
    return send(c, {});
  });

  // The office only, from here on

  api.use(async (c, next) => {
    if (c.get('me').role !== 'office') throw stop(403, 'Only the office can do that.');
    await next();
  });

  /** The first one who takes it keeps it, so two people don't both start calling. */
  api.post('/repairs/:id/seen', async (c) => {
    const repairId = key(c);
    await change(c, async (tx) => {
      await repairFor(tx, c.get('me'), repairId);
      await tx.query("update repairs set seen_by = $2 where id = $1 and seen_by = ''", [repairId, c.get('me').name]);
    });
    return sendRepair(c, repairId);
  });

  api.put('/managers/:id/missed', async (c) => {
    const managerId = key(c);
    await change(c, async (tx) => {
      const { rowCount } = await tx.query("update users set missed_at = now() where id = $1 and role = 'manager' and active", [managerId]);
      if (!rowCount) throw stop(404, 'That manager is no longer there.');
    });
    return send(c, { managers: await readManagers(db, await listUsers(db, managerId)) });
  });

  api.post('/repairs/:id/send-back', async (c) => {
    const repairId = key(c);
    const { reason } = await body(c, z.object({ reason: text.min(1) }));
    await change(c, async (tx) => {
      const r = await repairFor(tx, c.get('me'), repairId);
      // The same request again, after the first answer got lost on the way.
      if (r.status === 'new' && r.sent_back === reason) return;
      if (r.status === 'done') throw stop(409, 'This repair is already closed.');
      await archiveWork(tx, repairId, reason);
      await tx.query("update repairs set status = 'new', worker = '', worker_phone = '', told_on = null, scheduled_on = null, finished_on = null, manager_says = '', stuck = '', sent_back = $2 where id = $1", [repairId, reason]);
    });
    return sendRepair(c, repairId);
  });

  api.delete('/repairs/:id', async (c) => {
    await change(c, (tx) => tx.query('update repairs set deleted_at = now() where id = $1 and deleted_at is null', [key(c)]));
    return send(c, {});
  });

  api.put('/buildings/:id', async (c) => {
    const buildingId = key(c);
    const { was: seen, ...b } = await body(c, buildingBody);
    await change(c, async (tx) => {
      await tx.query('select 1 from buildings where id = $1 for update', [buildingId]);
      const [now] = await readBuildings(tx, { ids: [buildingId] });
      if (now) keepOthers(now, b, seen, ['units', 'color']);
      await tx.query(
        `insert into buildings (id, code, name, address, notes, color) values ($1, $2, $3, $4, $5, $6)
         on conflict (id) do update set code = $2, name = $3, address = $4, notes = $5, color = $6`,
        [buildingId, b.code, b.name, b.address, b.notes, b.color]);
      const labels = b.units.map((u) => u.label);
      // An apartment with repairs or marks on record stays, whatever the list says.
      await tx.query(
        `update units u set removed_at = now() where building_id = $1 and removed_at is null and label <> all($2)
           and not exists (select from repairs r where r.unit_id = u.id and r.deleted_at is null)
           and not exists (select from unit_marks m where m.unit_id = u.id and m.removed_at is null)
           -- One that someone else added in the meantime was never taken off by this person.
           and ($3::text[] is null or label = any($3))`, [buildingId, labels, Array.isArray(seen?.units) ? seen.units.map(String) : null]);
      await tx.query('update units set removed_at = null where building_id = $1 and removed_at is not null and label = any($2)', [buildingId, labels]);
      for (const u of b.units)
        await tx.query('insert into units (id, building_id, label) values ($1, $2, $3) on conflict (building_id, label) do nothing', [u.id, buildingId, u.label]);
    });
    return send(c, { buildings: await readBuildings(db, { ids: [buildingId] }), units: await readUnits(db, { buildings: [buildingId] }) });
  });

  api.put('/units/:id', async (c) => {
    const unitId = key(c);
    const { was: seen, ...u } = await body(c, unitBody);
    await change(c, async (tx) => {
      await tx.query('select 1 from units where id = $1 for update', [unitId]);
      const [now] = await readUnits(tx, { ids: [unitId] });
      if (now) {
        keepOthers(now, u, seen);
        await rememberTenant(tx, now, u.tenant);
      }
      const saved = await tx.query('update units set tenant = $2, phone = $3, notes = $4, rent = $5, lease_ends_on = $6 where id = $1 and removed_at is null',
        [unitId, u.tenant, u.phone, u.notes, u.rent, u.leaseEndsOn]);
      if (!saved.rowCount) throw stop(404, 'That apartment is no longer there.');
    });
    return send(c, { units: await readUnits(db, { ids: [unitId] }) });
  });

  // Marks on apartments. Managers, dispatchers and workers never get them, see data.ts.

  api.put('/mark-kinds/:id', async (c) => {
    const k = await body(c, z.object({ name: needed.max(40), color: z.number().int().min(0).max(99) }));
    await change(c, (tx) => tx.query('insert into mark_kinds (id, name, color) values ($1, $2, $3) on conflict (id) do update set name = $2, color = $3, removed_at = null', [key(c), k.name, k.color]));
    return send(c, { markKinds: await readMarkKinds(db) });
  });

  api.delete('/mark-kinds/:id', async (c) => {
    const kindId = key(c);
    await change(c, async (tx) => {
      await tx.query('select 1 from mark_kinds where id = $1 for update', [kindId]);
      const { rows } = await tx.query('select 1 from unit_marks m join units u on u.id = m.unit_id where m.kind_id = $1 and m.removed_at is null and u.removed_at is null limit 1', [kindId]);
      if (rows[0]) throw stop(409, 'An apartment still has this mark.');
      await tx.query('update mark_kinds set removed_at = now() where id = $1 and removed_at is null', [kindId]);
    });
    return send(c, { markKinds: await readMarkKinds(db) });
  });

  const sendUnit = async (c: Context<Env>) => send(c, { units: await readUnits(db, { ids: [key(c)] }) });

  api.put('/units/:id/marks/:mark', async (c) => {
    const m = await body(c, z.object({ kindId: id, reason: text.min(1), on: day }));
    await change(c, async (tx) => {
      const { rows } = await tx.query('select tenant from units where id = $1 and removed_at is null for update', [key(c)]);
      if (!rows[0]) throw stop(404, 'That apartment is no longer there.');
      const kind = await tx.query('select 1 from mark_kinds where id = $1 and removed_at is null for share', [m.kindId]);
      if (!kind.rows[0]) throw stop(409, 'Someone took this mark off the list. Pick another one.');
      const saved = await tx.query(
        `insert into unit_marks (id, unit_id, kind_id, reason, marked_by, marked_on, tenant) values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (id) do update set kind_id = $3, reason = $4, marked_by = $5, marked_on = $6, tenant = $7 where unit_marks.unit_id = $2 and unit_marks.removed_at is null`,
        [key(c, 'mark'), key(c), m.kindId, m.reason, c.get('me').name, m.on, rows[0].tenant]);
      if (!saved.rowCount) throw stop(409, 'Someone just took this mark off. Look at the apartment again.');
    });
    return sendUnit(c);
  });

  api.delete('/units/:id/marks/:mark', async (c) => {
    await change(c, (tx) => tx.query('update unit_marks set removed_at = now(), removed_by = $3 where unit_id = $1 and id = $2 and removed_at is null', [key(c), key(c, 'mark'), c.get('me').name]));
    return sendUnit(c);
  });

  /** Taken off by mistake. It comes back with its own date and name. */
  api.post('/units/:id/marks/:mark/restore', async (c) => {
    await change(c, async (tx) => {
      const { rows } = await tx.query("update unit_marks set removed_at = null, removed_by = '' where unit_id = $1 and id = $2 returning kind_id", [key(c), key(c, 'mark')]);
      if (!rows[0]) throw stop(404, 'That mark is no longer there.');
      await tx.query('update mark_kinds set removed_at = null where id = $1', [rows[0].kind_id]);
    });
    return send(c, { units: await readUnits(db, { ids: [key(c)] }), markKinds: await readMarkKinds(db) });
  });

  api.put('/policies/:id', async (c) => {
    const policyId = key(c);
    const { was: seen, ...p } = await body(c, policyBody);
    await change(c, async (tx) => {
      await tx.query('select 1 from policies where id = $1 for update', [policyId]);
      const [now] = await readPolicies(tx, { ids: [policyId] });
      if (now) keepOthers(now, p, seen, ['files', 'renews', 'renewedById']);
      // Set when a newer policy takes over, which can happen while this one is open on another screen.
      if (now && seen && seen.renewedById === p.renewedById) p.renewedById = now.renewedById;
      const saved = await tx.query(
        `insert into policies (id, building_id, kind, company, policy_number, contact, premium, coverage_limit, deductible, starts_on, ends_on, renewed_by_id,
           renewal_started_on, closed_on, notes, insured, lender, covers, caveats)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
         on conflict (id) do update set kind = $3, company = $4, policy_number = $5, contact = $6, premium = $7, coverage_limit = $8, deductible = $9,
           starts_on = $10, ends_on = $11, renewed_by_id = $12, renewal_started_on = $13, closed_on = $14, notes = $15, insured = $16, lender = $17, covers = $18, caveats = $19
           where policies.deleted_at is null and policies.building_id = $2`,
        [policyId, p.buildingId, p.kind, p.company, p.policyNumber, p.contact, p.premium, p.limit, p.deductible, p.startsOn, p.endsOn, p.renewedById,
          p.renewalStartedOn, p.closedOn, p.notes, p.insured ?? now?.insured ?? '', p.lender ?? now?.lender ?? '', JSON.stringify(p.covers ?? now?.covers ?? []), JSON.stringify(p.caveats ?? now?.caveats ?? [])]);
      if (!saved.rowCount) throw stop(404, 'That policy is no longer there.');
      await tx.query('update policy_files set removed_at = now() where policy_id = $1 and removed_at is null and id <> all($2) and ($3::text[] is null or id = any($3))',
        [policyId, p.files, Array.isArray(seen?.files) ? seen.files.map(String) : null]);
      if (p.renews) {
        const old = await tx.query(
          'update policies set renewed_by_id = $2 where id = $1 and building_id = $3 and deleted_at is null and (renewed_by_id is null or renewed_by_id = $2)',
          [p.renews, policyId, p.buildingId]);
        if (!old.rowCount) throw stop(409, 'That policy was already renewed.');
      }
    });
    return send(c, { policies: await readPolicies(db, { ids: p.renews ? [policyId, p.renews] : [policyId] }) });
  });

  api.put('/policies/:id/files/:file', async (c) => {
    const policyId = key(c);
    const about = z.object({ on: day, name: needed }).safeParse(c.req.query());
    if (!about.success) throw stop(400, 'The file has no name or date.');
    await keepFile(c, ['image/', 'application/pdf'], 'Add a PDF, JPEG, PNG or WebP file.', async (tx, file) => {
      const { rows } = await tx.query('select 1 from policies where id = $1 and deleted_at is null for update', [policyId]);
      if (!rows[0]) throw stop(404, 'That policy is no longer there.');
      return tx.query(
        `insert into policy_files (id, policy_id, name, added_on, file_key, content_type, bytes, user_id) values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (id) do nothing`,
        [key(c, 'file'), policyId, about.data.name, about.data.on, file.key, file.type, file.bytes, c.get('me').id]);
    });
    return send(c, { policies: await readPolicies(db, { ids: [policyId] }) });
  });

  api.get('/files/:id', async (c) => {
    const { rows } = await db.query(
      `select f.file_key, f.content_type from policy_files f join policies p on p.id = f.policy_id
       where f.id = $1 and f.removed_at is null and p.deleted_at is null`, [key(c)]);
    if (!rows[0]) throw stop(404, 'Not found.');
    return sendFile(c, rows[0]);
  });

  api.delete('/policies/:id', async (c) => {
    await change(c, async (tx) => {
      await tx.query('update policies set renewed_by_id = null where renewed_by_id = $1', [key(c)]);
      await tx.query('update policies set deleted_at = now() where id = $1 and deleted_at is null', [key(c)]);
    });
    return send(c, {});
  });

  api.put('/insurance-updates', async (c) => {
    const u = await body(c, updatesBody);
    await change(c, (tx) => tx.query(
      'insert into insurance_updates (before, people) values ($1, $2) on conflict (id) do update set before = $1, people = $2',
      [u.before, JSON.stringify(u.people)]));
    return send(c, { updates: await readUpdates(db) });
  });

  api.put('/reminders/:id', async (c) => {
    const reminderId = key(c);
    const { was: seen, ...r } = await body(c, reminderBody);
    await change(c, async (tx) => {
      await tx.query('select 1 from reminders where id = $1 for update', [reminderId]);
      const [now] = await readReminders(tx, { ids: [reminderId] });
      if (now) keepOthers(now, r, seen);
      else if (seen) throw stop(404, 'That date is no longer there.');
      await tx.query(
      `insert into reminders (id, building_id, title, due_on, every_months, done_on, closed) values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (id) do update set title = $3, due_on = $4, every_months = $5, done_on = $6, closed = $7`,
      [reminderId, r.buildingId, r.title, r.dueOn, r.everyMonths, r.doneOn, r.closed]);
    });
    return send(c, { reminders: await readReminders(db, { ids: [reminderId] }) });
  });

  api.delete('/reminders/:id', async (c) => {
    await change(c, (tx) => tx.query('delete from reminders where id = $1', [key(c)]));
    return send(c, {});
  });

  api.put('/users/:id', async (c) => {
    const userId = key(c);
    const u = await body(c, userBody);
    if (userId === c.get('me').id && (!u.active || u.role !== 'office')) throw stop(400, 'You can not remove your own access. Ask someone else in the office.');
    await change(c, async (tx) => {
      const { rows } = await tx.query('select role, owner from users where id = $1 for update', [userId]);
      if (rows[0]?.owner && !c.get('me').owner) throw stop(403, OWNER_ONLY);
      await tx.query(
        `insert into users (id, name, email, role, active, phone, opens_on) values ($1, $2, $3, $4, $5, coalesce($6, ''), coalesce($7, 'home'))
         on conflict (id) do update set name = $2, email = $3, role = $4, active = $5, phone = coalesce($6, users.phone), opens_on = coalesce($7, users.opens_on)`,
        [userId, u.name, u.email, u.role, u.active, u.phone ?? null, u.opensOn ?? null]);
      // A device that came in through a manager's link must not wake up with the office's rights.
      if (!u.active || (rows[0] && rows[0].role !== u.role)) await removeEntry(tx, userId);
      await tx.query('delete from user_buildings where user_id = $1', [userId]);
      if (u.role === 'manager')
        await tx.query('insert into user_buildings (user_id, building_id) select $1, unnest($2::text[]) on conflict do nothing', [userId, u.buildingIds]);
      if (!u.active || !u.email) await tx.query('delete from password_links where user_id = $1', [userId]);
    });
    const users = await listUsers(db, userId);
    return send(c, { users });
  });

  /** For a new person, or someone who forgot their password. The office passes the link on. */
  api.post('/users/:id/link', async (c) => {
    const [user] = await listUsers(db, key(c));
    if (!user?.active) throw stop(404, 'That person can not sign in right now.');
    // Whoever has that link becomes the owner.
    if (user.owner && !c.get('me').owner) throw stop(403, OWNER_ONLY);
    if (!user.email) throw stop(400, 'Add an email first, or send their personal link instead.');
    return c.json({ url: passwordUrl(publicUrl, await createPasswordLink(db, user.id)) });
  });

  /** The page of a manager or dispatcher, without a password. */
  api.post('/users/:id/entry', async (c) => {
    const [user] = await listUsers(db, key(c));
    if (!user?.active || user.role === 'office') throw stop(404, NO_ENTRY);
    return c.json(linkTo('m', await createEntryLink(db, user.id, c.get('me').id)));
  });

  api.delete('/users/:id/entry', async (c) => {
    const [user] = await listUsers(db, key(c));
    if (!user || user.role === 'office') throw stop(404, NO_ENTRY);
    await change(c, (tx) => removeEntry(tx, user.id));
    return send(c, {});
  });

  addImports(api, db);
  addHelper(api, db, helper);
  addSending(api, sender);

  api.notFound((c) => c.json({ error: 'Not found.' }, 404));
  app.route('/api', api);
  return app;
}

/** The secret sits after the #, which browsers never send to a server or write in its logs. */
export const passwordUrl = (publicUrl: string, token: string) => `${publicUrl.replace(/\/+$/, '')}/#password-${token}`;
