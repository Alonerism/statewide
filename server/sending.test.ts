import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sampleData } from '../src/data/sample';
import type { Data, Repair, SendingPage } from '../src/data/types';
import { addDays, today } from '../src/lib/dates';
import { es } from '../src/words/es';
import { createApp } from './app';
import { createPasswordLink } from './auth';
import { usNumber, WHY, type Outside } from './carriers';
import { connect, migrate, type Db } from './db';
import { loadSample } from './sample';
import { createSender, type Sender } from './sending';

const base = process.env.TEST_DATABASE_URL;
const KEY = 'made-up-quo-key';
const NOON = new Date(2027, 0, 4, 12);

describe('a phone number', () => {
  it('is read however it was typed', () => {
    expect(['(310) 555-0142', '1-310-555-0142 ext. 4', '+1 310 555 0142', '555-0142', '110 555 0142', ''].map(usNumber)).toEqual(['+13105550142', '+13105550142', '+13105550142', null, null, null]);
  });
  it('has a Spanish text for everything that can go wrong', () => {
    expect(Object.values(WHY).filter((w) => !es[w])).toEqual([]);
  });
});

describe.skipIf(!base)('sending', () => {
  const name = `statewide_test_${randomBytes(6).toString('hex')}`;
  let admin: pg.Client;
  let db: Db;
  let app: ReturnType<typeof createApp>;
  let sender: Sender;
  const cookies: Record<string, string> = {};
  /** What the stand-in services were asked, and what they answer. */
  let texts: { to: string[]; content: string; from: string }[] = [];
  let mails: { to?: unknown; subject?: unknown; text?: unknown }[] = [];
  let quo: { status: number; body: object } | 'silent';
  let later = 'queued';
  let numbers = [{ id: 'PN1', phoneNumber: '+13105550100', name: 'Office' }];
  const json = (status: number, body: object) => new Response(JSON.stringify(body), { status });
  const outside: Outside = {
    fetch: async (url, init) => {
      expect(url.startsWith('https://api.quo.com/')).toBe(true);
      if ((init.headers as Record<string, string>).authorization !== KEY) return json(401, { title: 'Unauthorized' });
      if (url.includes('/phone-numbers')) return json(200, { data: numbers });
      if (init.method !== 'POST') return json(200, { data: { status: later } });
      if (quo === 'silent') throw new TypeError('fetch failed');
      if (quo.status === 202) texts.push(JSON.parse(init.body as string));
      return json(quo.status, quo.body);
    },
    mailer: ({ pass }) => ({
      verify: async () => { if (pass !== 'abcdefghijklmnop') throw Object.assign(new Error(), { code: 'EAUTH' }); },
      sendMail: async (m) => { mails.push(m); return { messageId: '<1>' }; },
    }),
  };
  const ask = async (who: string, method: string, url: string, body?: object) => {
    const res = await app.request(`/api${url}`, { method, headers: { 'x-statewide': '1', cookie: cookies[who], ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, body: (await res.json()) as any, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const enter = async (who: string) => { cookies[who] = (await ask(who, 'POST', '/password', { token: await createPasswordLink(db, who), password: 'correct horse battery' })).cookie; };
  const data = async (who = 'o1') => (await ask(who, 'GET', '/data')).body.data as Data;
  const page = async () => (await ask('o1', 'GET', '/sending')).body as SendingPage;
  const job = async (who = 'o1') => (await data(who)).repairs.find((r) => r.id === 'j1') as Repair;
  const sendIt = (id: string, by = 'text', who = 'o1') => ask(who, 'POST', '/repairs/j1/send', { id, by, language: 'en' });

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: base });
    await admin.connect();
    await admin.query(`create database ${name}`);
    const url = new URL(base!);
    url.pathname = `/${name}`;
    db = connect(url.href);
    await migrate(db);
    await loadSample(db, sampleData());
    await db.query("insert into users (id, name, email, role) values ('o1', 'Olive Office', 'olive@example.com', 'office'), ('d9', 'Dan Sends', 'dan@example.com', 'dispatcher')");
    await db.query("update users set email = 'ramon@example.com' where id = 'm1'");
    await db.query("insert into workers (id, name, phone, email) values ('wx', 'Wanda Works', '(310) 555-0142', 'wanda@example.com')");
    sender = createSender({ db, key: randomBytes(32), publicUrl: 'https://statewide.example', outside });
    app = createApp({ db, sender, publicUrl: 'https://statewide.example', files: { put: async () => {}, get: async () => null, remove: async () => {} } });
    await Promise.all(['o1', 'd9', 'm1'].map(enter));
    await ask('o1', 'POST', '/repairs', { id: 'j1', buildingId: 'b2', unitId: 'b2-402', title: 'Leak', details: 'Under the sink', urgent: false, status: 'scheduled', worker: 'Wanda Works', scheduledOn: null, reportedOn: today(), doneOn: null, workDone: '', cost: null });
  });
  afterAll(async () => {
    await db?.end();
    await admin?.query(`drop database if exists ${name} with (force)`);
    await admin?.end();
  });
  beforeEach(() => {
    texts = [];
    mails = [];
    later = 'queued';
    quo = { status: 202, body: { data: { id: 'AC1', status: 'queued' } } };
  });

  it('sends nothing before something is connected', async () => {
    expect((await data('d9')).sending).toEqual({ text: false, email: false, failed: 0 });
    expect((await sendIt('m0')).status).toBe(409);
    expect((await job()).toldOn).toBeNull();
    await sender.warn(NOON);
    expect([texts, mails, (await page()).messages]).toEqual([[], [], []]);
  });
  it('is set up by the office alone', async () => {
    for (const who of ['d9', 'm1']) {
      expect((await ask(who, 'GET', '/sending')).status).toBe(403);
      expect((await ask(who, 'PUT', '/sending/text', { provider: 'quo', secret: KEY })).status).toBe(403);
    }
    expect((await data('m1')).sending).toBeUndefined();
  });
  it('tries a key before it is kept, and never shows it again', async () => {
    expect((await ask('o1', 'PUT', '/sending/text', { provider: 'quo', secret: 'wrong' })).status).toBe(400);
    expect((await ask('o1', 'PUT', '/sending/email', { provider: 'quo', secret: KEY })).status).toBe(400);
    expect((await ask('o1', 'PUT', '/sending/text', { provider: 'practice', secret: '', from: 'x' })).status).toBe(400);
    numbers = [...numbers, { id: 'PN2', phoneNumber: '+13105550101', name: 'Second' }];
    expect((await ask('o1', 'PUT', '/sending/text', { provider: 'quo', secret: KEY })).body.choose).toHaveLength(2);
    expect((await page()).text).toBeNull();
    const { body } = await ask('o1', 'PUT', '/sending/text', { provider: 'quo', secret: KEY, numberId: 'PN2' });
    expect(body.page.text).toMatchObject({ provider: 'quo', from: '+13105550101', works: true, by: 'Olive Office' });
    // Google shows its password in groups of four.
    await ask('o1', 'PUT', '/sending/email', { provider: 'google', secret: 'abcd efgh ijkl mnop', address: 'admin@example.com' });
    expect((await data('d9')).sending).toMatchObject({ text: true, email: true });
    const held = JSON.stringify([await page(), await data(), (await db.query('select * from changes')).rows, (await db.query("select encode(secret, 'escape') from sending_accounts")).rows]);
    expect(held).toContain('PN2');
    for (const secret of [KEY, 'abcdefgh', 'abcd efgh']) expect(held).not.toContain(secret);
  });
  it('opens nothing with another lock', async () => {
    const other = createSender({ db, key: randomBytes(32), publicUrl: '', outside });
    expect((await other.page()).text?.works).toBe(false);
    expect(await other.summary()).toMatchObject({ text: false, email: false });
  });
  it('texts a job once, however often it is asked', async () => {
    const { body } = await sendIt('m1', 'text', 'd9');
    expect(body.repairs[0]).toMatchObject({ toldOn: today(), sent: { by: 'text', state: 'sent', why: '' } });
    await sendIt('m1', 'text', 'd9');
    expect(texts).toHaveLength(1);
    expect(texts[0]).toMatchObject({ from: 'PN2', to: ['+13105550142'] });
    const link = texts[0].content.match(/https:\/\/statewide\.example\/#job-([0-9a-f]{32})/)!;
    expect((await app.request('/api/job', { headers: { 'x-statewide': '1', 'x-job': link[1] } })).status).toBe(200);
    // The link and the tenant's phone are only in the text itself.
    expect(JSON.stringify((await db.query('select * from messages')).rows)).not.toContain(link[1]);
    expect((await ask('m1', 'GET', '/data')).body.data.repairs.find((r: Repair) => r.id === 'j1')?.sent).toBeUndefined();
    expect((await ask('m1', 'POST', '/repairs/j1/send', { id: 'x', by: 'text', language: 'en' })).status).toBe(403);
  });
  it('says when it arrived', async () => {
    later = 'delivered';
    await db.query("update messages set looked_at = now() - interval '1 minute'");
    await sender.follow();
    expect(await job('d9')).toMatchObject({ toldOn: today(), sent: { state: 'delivered' } });
  });
  it('puts the job back when a text does not arrive', async () => {
    await sendIt('m2');
    later = 'undelivered';
    await db.query("update messages set looked_at = now() - interval '1 minute'");
    await sender.follow();
    expect(await job()).toMatchObject({ toldOn: null, sent: { state: 'failed', why: WHY.lost } });
    expect((await page()).messages[0]).toMatchObject({ id: 'm2', state: 'failed', why: WHY.lost, name: 'Wanda Works' });
  });
  it('leaves the job sent when a later message got through', async () => {
    await sendIt('m3');
    await sendIt('m4', 'email');
    expect(mails[0]).toMatchObject({ subject: 'Leak', to: { address: 'wanda@example.com' } });
    later = 'failed';
    await db.query("update messages set looked_at = now() - interval '1 minute'");
    await sender.follow();
    expect(await job()).toMatchObject({ toldOn: today(), sent: { by: 'email', state: 'sent' } });
  });
  it('explains what went wrong', async () => {
    await ask('o1', 'PATCH', '/repairs/j1', { toldOn: null });
    const tries: [typeof quo, string][] = [
      [{ status: 400, body: { title: 'A2P Registration Not Approved' } }, WHY.waiting], [{ status: 400, body: { title: 'User Opted Out' } }, WHY.stopped],
      [{ status: 402, body: { title: 'Not Enough Credits' } }, WHY.credit], [{ status: 400, body: { title: 'Invalid `to` Phone Number' } }, WHY.number], ['silent', WHY.unsure],
    ];
    for (const [i, [answer, why]] of tries.entries()) {
      quo = answer;
      expect((await sendIt(`w${i}`)).body.repairs[0]).toMatchObject({ toldOn: null, sent: { state: 'failed', why } });
    }
    await ask('o1', 'PATCH', '/repairs/j1', { worker: 'Someone New', workerPhone: '555-0142' });
    expect((await sendIt('w9')).body.repairs[0].sent).toEqual({ by: 'text', state: 'failed', why: WHY.area });
  });
  it('stops a page that keeps sending', async () => {
    let status = 200;
    for (let i = 0; i < 12 && status === 200; i++) status = (await sendIt(`z${i}`)).status;
    expect(status).toBe(429);
  });

  describe('insurance warnings', () => {
    const people = [{ id: 'p1', name: 'Ira', email: 'ira@example.com', phone: '', by: 'email' }, { id: 'p2', name: 'Bo', email: 'bo@example.com', phone: '310-555-0177', by: 'both' }];
    beforeAll(async () => {
      await db.query('update policies set closed_on = $1', [today()]);
      await db.query(`insert into policies (id, building_id, kind, company, starts_on, ends_on) values ('i1', 'b1', 'Flood', 'Made Up Mutual', $1, $2), ('i2', 'b2', 'Flood', 'Made Up Mutual', $1, $3)`, [addDays(today(), -300), addDays(today(), 25), addDays(today(), 200)]);
      await ask('o1', 'PUT', '/insurance-updates', { every: 'needed', before: [60, 30, 7], people });
    });
    it('go out by day, to everyone who was picked, once', async () => {
      await sender.warn(new Date(2027, 0, 4, 5));
      expect(mails).toEqual([]);
      await sender.warn(NOON);
      await sender.warn(NOON);
      expect(mails.map((m) => (m.to as { address: string }).address)).toEqual(['ira@example.com', 'bo@example.com']);
      expect(mails[0].text).toContain('Made Up Mutual');
      expect(texts.map((x) => x.to)).toEqual([['+13105550177']]);
      expect(texts[0].content.length).toBeLessThan(300);
    });
    it('are put together when there are several', async () => {
      await db.query("update policies set ends_on = $1 where id in ('i1', 'i2')", [addDays(today(), 6)]);
      await sender.warn(NOON);
      expect(mails).toHaveLength(2);
      expect(mails[0].subject).toBe('2 insurance policies to look at');
    });
    it('are tried again after an hour when they fail, and the office sees it', async () => {
      await db.query("update policies set ends_on = $1 where id = 'i1'", [addDays(today(), 5)]);
      quo = { status: 500, body: {} };
      await sender.warn(NOON);
      await sender.warn(NOON);
      expect((await data()).sending?.failed).toBe(1);
      expect((await page()).messages.filter((m) => m.about === 'policy' && m.state === 'failed')).toHaveLength(1);
      quo = { status: 202, body: { data: { id: 'AC2' } } };
      await db.query("update messages set created_at = created_at - interval '2 hours'");
      await sender.warn(NOON);
      expect(texts).toHaveLength(1);
      expect((await data()).sending?.failed).toBe(0);
    });
  });
  it('can be disconnected', async () => {
    expect((await ask('o1', 'DELETE', '/sending/text')).body.page.text).toBeNull();
    expect((await data()).sending).toMatchObject({ text: false, email: true });
  });
});
