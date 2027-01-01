import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Hono } from 'hono';
import { z } from 'zod';
import type { SentMessage, SendingAccount, SendingPage, User } from '../src/data/types';
import { today } from '../src/lib/dates';
import { policyNotices } from '../src/lib/insurance';
import { inLanguage } from '../src/lib/language';
import { messageFor } from '../src/lib/message';
import { titleShown } from '../src/lib/problems';
import { body, stop, type Env } from './app';
import { account, carrierFor, channelOf, NotSent, outside, tryAccount, usNumber, WHY, type Account, type Carrier, type Channel, type Outside } from './carriers';
import { readAll } from './data';
import { transaction, type Db } from './db';

/** Many more than an office sends, and a stop for a page or person that keeps sending. */
const PER_DAY = 300;
const PER_JOB_A_DAY = 12;
/** Nobody wants an insurance warning at night. */
const FROM_HOUR = 8;
const TO_HOUR = 18;
const WARN_TRIES = 3;
/** After this long without word, a text stays "sent". */
const FOLLOW_DAYS = 2;

/** Locks the keys and passwords. It lies next to the files and not in the database, so a copy of the database alone opens nothing. */
export async function sendingKey(folder: string): Promise<Buffer> {
  const file = path.join(folder, 'sending.key');
  try {
    return Buffer.from((await readFile(file, 'utf8')).trim(), 'hex');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  const key = randomBytes(32);
  await mkdir(folder, { recursive: true });
  await writeFile(file, key.toString('hex'), { mode: 0o600, flag: 'wx' });
  return key;
}

function lock(key: Buffer, text: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]);
}

/** Null when it was locked with another key, such as after moving only the database to a new server. */
function unlock(key: Buffer, held: Buffer): string | null {
  try {
    const d = createDecipheriv('aes-256-gcm', key, held.subarray(0, 12));
    d.setAuthTag(held.subarray(-16));
    return Buffer.concat([d.update(held.subarray(12, -16)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

interface Message { id: string; channel: Channel; about: 'job' | 'policy' | 'test'; repairId?: string; keys?: string[]; name: string; address: string; subject: string; text: string; by: string | null }
type Result = { state: SentMessage['state']; why: string };

export interface SendingSettings {
  db: Db;
  key: Buffer;
  publicUrl: string;
  outside?: Outside;
  /** Offers a service that sends nothing, to try things out. */
  practice?: boolean;
}

export function createSender({ db, key, publicUrl, outside: out = outside, practice = false }: SendingSettings) {
  async function accountFor(channel: Channel): Promise<Account | null> {
    const { rows } = await db.query('select provider, shown, secret from sending_accounts where channel = $1', [channel]);
    const secret = rows[0] && unlock(key, rows[0].secret);
    if (typeof secret !== 'string' || (rows[0].provider === 'practice' && !practice)) return null;
    return { ...rows[0].shown, provider: rows[0].provider, secret } as Account;
  }

  /** Writes it down first, so a message that is asked for twice only goes once. */
  async function send(m: Message): Promise<Result> {
    const using = await accountFor(m.channel);
    if (!using) throw stop(409, 'That is not connected yet. See Texts and emails.');
    const to = m.channel === 'text' ? usNumber(m.address) : m.address;
    const { rowCount } = await db.query(
      `insert into messages (id, channel, about, repair_id, keys, name, address, subject, provider, sent_by) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) on conflict (id) do nothing`,
      [m.id, m.channel, m.about, m.repairId ?? null, m.keys ?? [], m.name, m.address, m.subject, using.provider, m.by]);
    if (!rowCount) return (await db.query('select state, why from messages where id = $1', [m.id])).rows[0];
    let result: Result = { state: 'sent', why: '' };
    let itsId = '';
    try {
      if (!to) throw new NotSent(m.address.replace(/\D/g, '').length === 7 ? WHY.area : WHY.number);
      itsId = await carrierFor(using, out).send({ id: m.id, to, subject: m.subject, text: m.text });
    } catch (e) {
      if (!(e instanceof NotSent)) console.error('Could not send a message:', (e as Error).name);
      result = { state: 'failed', why: e instanceof NotSent ? e.message : WHY.refused };
    }
    await db.query('update messages set state = $2, why = $3, provider_id = $4 where id = $1', [m.id, result.state, result.why, itsId]);
    return result;
  }

  /** A text that fell through puts its job back among the ones not sent, unless another one went out since. */
  const fell = (id: string, why: string) => transaction(db, null, async (tx) => {
    const { rows } = await tx.query("update messages set state = 'failed', why = $2 where id = $1 and state in ('sending', 'sent') returning repair_id, name, created_at", [id, why]);
    if (rows[0]?.repair_id)
      await tx.query(
        `update repairs set told_on = null, put_away_on = null where id = $1 and status = 'scheduled' and worker = $2
           and not exists (select 1 from messages where repair_id = $1 and state <> 'failed' and created_at > $3)`, [rows[0].repair_id, rows[0].name, rows[0].created_at]);
  });

  /** Asks the service what became of the texts that are still on their way. Less and less often, the longer it takes. */
  async function follow() {
    const stuck = await db.query("select id from messages where state = 'sending' and created_at < now() - interval '5 minutes'");
    for (const { id } of stuck.rows) await fell(id, WHY.unsure);
    const { rows } = await db.query(
      `update messages set looked_at = now() where id in (
         select id from messages where state = 'sent' and channel = 'text' and provider_id <> '' and created_at > now() - make_interval(days => $1)
           and now() - looked_at >= (now() - created_at) / 4 order by created_at limit 50) returning id, provider, provider_id`, [FOLLOW_DAYS]);
    if (!rows.length) return;
    const using = await accountFor('text');
    const carrier: Carrier | null = using && carrierFor(using, out);
    for (const m of rows) {
      if (!carrier?.look || m.provider !== using?.provider) continue;
      const found = await carrier.look(m.provider_id).catch(() => null);
      if (found?.arrived) await db.query("update messages set state = 'delivered' where id = $1 and state = 'sent'", [m.id]);
      else if (found) await fell(m.id, found.why);
    }
  }

  const connected = async () => ({ text: (await accountFor('text')) !== null, email: (await accountFor('email')) !== null });

  /** The warnings before a policy ends. Everything that is due for one person goes in one message, and never twice to the same address. */
  async function warn(now = new Date()) {
    if (now.getHours() < FROM_HOUR || now.getHours() >= TO_HOUR) return;
    const on = await connected();
    if (!on.text && !on.email) return;
    const data = await readAll(db, { role: 'office' } as User, []);
    const people = data.updates?.people ?? [];
    const due = people.length ? policyNotices(data, today()) : [];
    if (!due.length) return;
    for (const p of people)
      for (const channel of ['email', 'text'] as const) {
        const address = channel === 'email' ? p.email : p.phone;
        if (!on[channel] || !address || (p.by !== channel && p.by !== 'both')) continue;
        const { rows } = await db.query(
          `select k as key from messages, unnest(keys) k where about = 'policy' and channel = $1 and address = $2
           group by k having bool_or(state <> 'failed') or count(*) >= $3 or max(created_at) > now() - interval '1 hour'`, [channel, address, WARN_TRIES]);
        const fresh = due.filter((n) => !rows.some((r) => r.key === n.key));
        if (!fresh.length) continue;
        const link = `${publicUrl.replace(/\/+$/, '')}/#insurance`;
        const short = fresh.map((n) => n.short.replace(/^StateWide: /, ''));
        await send({
          id: randomBytes(12).toString('hex'), channel, about: 'policy', keys: fresh.map((n) => n.key), name: p.name, address, by: null,
          subject: fresh.length === 1 ? fresh[0].subject : `${fresh.length} insurance policies to look at`,
          text: channel === 'email' ? [...fresh.map((n) => n.text), `Open StateWide: ${link}`].join('\n\n')
            : [`StateWide: ${short[0]}`, ...short.slice(1, 5), short.length > 5 && `and ${short.length - 5} more`, link].filter(Boolean).join('\n'),
        });
      }
  }

  /** The job, with a link of its own, to the worker it was given to. */
  async function sendJob({ id, repairId, channel, language, link, me }: { id: string; repairId: string; channel: Channel; language: 'en' | 'es'; link: string; me: User }): Promise<Result> {
    const data = await readAll(db, { role: 'office' } as User, []);
    const r = data.repairs.find((x) => x.id === repairId)!;
    const worker = data.workers?.find((w) => w.name === r.worker);
    const address = channel === 'email' ? worker?.email : r.workerPhone || worker?.phone;
    if (!address) throw stop(400, channel === 'email' ? 'That worker has no email address on the list.' : 'That worker has no phone number.');
    const { subject, text } = inLanguage(language, () => ({ subject: titleShown(r.title), text: messageFor(data, r, link) }));
    const result = await send({ id, channel, about: 'job', repairId, name: r.worker, address, subject, text, by: me.id });
    if (result.state !== 'failed')
      await transaction(db, me.id, (tx) => tx.query("update repairs set told_on = $2 where id = $1 and status = 'scheduled' and worker = $3", [repairId, today(), r.worker]));
    return result;
  }

  /** Stops when too much went out already. */
  async function room(repairId?: string) {
    const { rows } = await db.query(`select count(*)::int as all, count(*) filter (where repair_id = $1)::int as job from messages where created_at > now() - interval '1 day'`, [repairId ?? null]);
    if (rows[0].all >= PER_DAY || rows[0].job >= PER_JOB_A_DAY) throw stop(429, 'Too many messages went out today. Send this one from your own phone.');
  }

  /** For the pages: which buttons can send, and how many insurance warnings did not get through. */
  async function summary() {
    const { rows } = await db.query(
      `select count(*)::int as failed from (select distinct on (channel, address) state from messages where about = 'policy' and created_at > now() - interval '14 days' order by channel, address, created_at desc) m where state = 'failed'`);
    return { ...(await connected()), failed: rows[0].failed as number };
  }

  async function page(): Promise<SendingPage> {
    const { rows } = await db.query(`select a.channel, a.provider, a.shown, a.secret, a.changed_at, coalesce(u.name, '') as by from sending_accounts a left join users u on u.id = a.changed_by`);
    const at = (channel: Channel): SendingAccount | null => {
      const a = rows.find((r) => r.channel === channel);
      return a ? { provider: a.provider, from: a.shown.number ?? a.shown.address ?? a.shown.from, by: a.by, on: new Date(a.changed_at).toISOString(), works: unlock(key, a.secret) !== null && (a.provider !== 'practice' || practice) } : null;
    };
    const sent = await db.query(
      `select m.id, m.channel, m.about, m.repair_id as "repairId", m.name, m.address, m.subject, m.state, m.why, m.created_at as at, coalesce(u.name, '') as by
       from messages m left join users u on u.id = m.sent_by order by m.created_at desc, m.id limit 100`);
    return { text: at('text'), email: at('email'), practice, messages: sent.rows.map((m) => ({ ...m, at: m.at.toISOString() })) };
  }

  async function connect(channel: Channel, a: Account, me: User): Promise<{ choose: { id: string; number: string; name: string }[] } | null> {
    if (a.provider === 'practice' ? !practice : channelOf[a.provider] !== channel) throw stop(400, 'Something in the form is not right.');
    let works: Account;
    try {
      const found = await tryAccount(a, out);
      if (Array.isArray(found)) {
        if (!found.length) throw stop(400, 'That account has no phone number yet. Get one there first.');
        return { choose: found };
      }
      works = found;
    } catch (e) {
      if (e instanceof NotSent) throw stop(400, e.message === WHY.key ? 'The account did not accept that key or password. Copy it again.' : e.message);
      throw e;
    }
    const { provider, secret, ...shown } = works;
    await transaction(db, me.id, async (tx) => {
      await tx.query(
        `insert into sending_accounts (channel, provider, shown, secret, changed_by) values ($1, $2, $3, $4, $5)
         on conflict (channel) do update set provider = $2, shown = $3, secret = $4, changed_by = $5, changed_at = now()`, [channel, provider, shown, lock(key, secret), me.id]);
      await note(tx, channel, 'update', { provider, ...shown }, me);
    });
    return null;
  }

  /** The history has everything but the secret. */
  const note = (tx: Pick<Db, 'query'>, channel: Channel, action: string, after: object | null, me: User) =>
    tx.query("insert into changes (user_id, record, record_id, action, after) values ($1, 'sending_accounts', $2, $3, $4)", [me.id, channel, action, after]);
  const disconnect = (channel: Channel, me: User) => transaction(db, me.id, async (tx) => {
    await tx.query('delete from sending_accounts where channel = $1', [channel]);
    await note(tx, channel, 'delete', null, me);
  });

  return { send, sendJob, follow, warn, room, summary, page, connect, disconnect };
}
export type Sender = ReturnType<typeof createSender>;

/** Office only, which the caller sees to. */
export function addSending(api: Hono<Env>, sender: Sender) {
  const which = (s: string): Channel => {
    if (s !== 'text' && s !== 'email') throw stop(404, 'Not found.');
    return s;
  };
  api.get('/sending', async (c) => c.json(await sender.page()));
  api.put('/sending/:channel', async (c) => c.json({ choose: (await sender.connect(which(c.req.param('channel')), await body(c, account), c.get('me')))?.choose ?? null, page: await sender.page() }));
  api.delete('/sending/:channel', async (c) => {
    await sender.disconnect(which(c.req.param('channel')), c.get('me'));
    return c.json({ page: await sender.page() });
  });
  api.post('/sending/:channel/test', async (c) => {
    const channel = which(c.req.param('channel'));
    const { id, to } = await body(c, z.object({ id: z.string().regex(/^[A-Za-z0-9-]{1,40}$/), to: z.string().trim().min(1).max(200) }));
    if (channel === 'email' && !z.email().safeParse(to).success) throw stop(400, 'Check the email address.');
    await sender.room();
    await sender.send({ id, channel, about: 'test', name: c.get('me').name, address: to, subject: 'StateWide test', text: 'This is a test from StateWide. Sending works.', by: c.get('me').id });
    return c.json({ page: await sender.page() });
  });
}
