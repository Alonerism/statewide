import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sampleData } from '../src/data/sample';
import type { Data, ImportReview, Policy, Repair, User } from '../src/data/types';
import { createApp } from './app';
import { createPasswordLink } from './auth';
import { connect, migrate, type Db } from './db';
import { folderStore } from './files';
import { loadSample } from './sample';

// Needs a Postgres where this address may create databases. Each run makes its own and drops it.
const base = process.env.TEST_DATABASE_URL;
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PDF = new TextEncoder().encode('%PDF-1.7 made up');

describe.skipIf(!base)('server', () => {
  const name = `statewide_test_${randomBytes(6).toString('hex')}`;
  let admin: pg.Client;
  let db: Db;
  let folder: string;
  let app: ReturnType<typeof createApp>;
  let office: Person;
  /** Looks after b2 and b3. */
  let ramon: Person;
  let nobody: Person;

  class Person {
    cookie = '';
    async ask(method: string, url: string, body?: unknown, headers: Record<string, string> = { 'x-statewide': '1' }) {
      const raw = body instanceof Uint8Array;
      const res = await app.request(`/api${url}`, {
        method,
        headers: { cookie: this.cookie, ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...headers },
        body: raw ? new Blob([new Uint8Array(body)]) : body ? JSON.stringify(body) : undefined,
      });
      const set = res.headers.get('set-cookie');
      if (set) this.cookie = set.split(';')[0];
      return res;
    }
    async data() {
      return (await (await this.ask('GET', '/data')).json()) as { me: User; users: User[]; data: Data };
    }
    async status(method: string, url: string, body?: unknown) {
      return (await this.ask(method, url, body)).status;
    }
    async repair(id: string) {
      return (await this.data()).data.repairs.find((r) => r.id === id);
    }
  }

  const enter = async (userId: string, password = 'correct horse battery') => {
    const p = new Person();
    expect(await p.status('POST', '/password', { token: await createPasswordLink(db, userId), password })).toBe(200);
    return p;
  };
  const request = (id: string, more: Partial<Repair> = {}) => ({
    id, buildingId: 'b2', unitId: 'b2-402', title: 'Broken window', details: 'Cracked', urgent: false, status: 'new', worker: '',
    scheduledOn: null, reportedOn: '2026-12-30', doneOn: null, workDone: '', cost: null, ...more,
  });

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: base });
    await admin.connect();
    await admin.query(`create database ${name}`);
    const url = new URL(base!);
    url.pathname = `/${name}`;
    db = connect(url.href);
    expect(await migrate(db)).not.toEqual([]);
    expect(await migrate(db)).toEqual([]);
    await loadSample(db, sampleData());
    await db.query("insert into users (id, name, email, role) values ('o1', 'Olive Office', 'olive@example.com', 'office')");
    folder = await mkdtemp(path.join(tmpdir(), 'statewide-'));
    app = createApp({ db, files: await folderStore(folder), publicUrl: 'http://localhost', addressOf: (c) => c.req.header('x-test-address') ?? 'a' });
    office = await enter('o1');
    ramon = await enter('m1');
    nobody = new Person();
  });
  afterAll(async () => {
    await db?.end();
    await admin.query(`drop database if exists ${name}`);
    await admin.end();
    if (folder) await rm(folder, { recursive: true });
  });

  it('gives the office the same data that went in', async () => {
    const { data, me, users } = await office.data();
    const sample = sampleData();
    const sorted = <T extends { id: string }>(l: T[]) => [...l].sort((a, b) => a.id.localeCompare(b.id));
    expect(sorted(data.units)).toEqual(sorted(sample.units).map((u) => ({ ...u, past: [], marks: u.marks ?? [] })));
    expect(data.markKinds).toEqual(sample.markKinds);
    expect(sorted(data.policies)).toEqual(sorted(sample.policies).map((p) => ({ insured: '', lender: '', covers: [], caveats: [], ...p, files: [] })));
    expect(data.updates).toBeUndefined();
    expect(sorted(data.reminders)).toEqual(sorted(sample.reminders));
    expect(sorted(data.repairs)).toEqual(sorted(sample.repairs).map((r) => ({ type: '', hours: null, finishedOn: null, managerSays: '', workerPhone: '', toldOn: null, putAwayOn: null, earlier: [], tenant: '', stuck: '', seenBy: '', sent: null, ...r, photos: [], receipts: undefined })));
    expect(me.role).toBe('office');
    expect(users).toHaveLength(3 + (sample.dispatchers ?? []).length);
    expect(JSON.stringify(users)).not.toContain('scrypt');
  });

  it('lets only the office ask Claude, and says when it is not connected', async () => {
    const asked = { asked: 'leaks', before: [], language: 'en', page: 'home' };
    expect(await nobody.status('POST', '/helper', asked)).toBe(401);
    expect(await ramon.status('POST', '/helper', asked)).toBe(403);
    expect(await (await office.ask('POST', '/helper', asked)).json()).toEqual({ off: true });
  });

  describe('signing in', () => {
    it('shows nothing to someone who is not signed in', async () => {
      for (const url of ['/data', '/photos/x', '/files/x']) expect(await nobody.status('GET', url)).toBe(401);
      expect(await nobody.status('POST', '/repairs', request('x1'))).toBe(401);
      expect(await nobody.status('GET', '/health')).toBe(200);
    });
    it('takes the right password and only that one', async () => {
      const p = new Person();
      const wrong = await p.ask('POST', '/session', { email: 'olive@example.com', password: 'wrong' });
      const unknown = await p.ask('POST', '/session', { email: 'who@example.com', password: 'wrong' });
      expect([wrong.status, unknown.status]).toEqual([401, 401]);
      expect(await wrong.text()).toBe(await unknown.text());
      const ok = await p.ask('POST', '/session', { email: ' OLIVE@example.com', password: 'correct horse battery' });
      expect(ok.status).toBe(200);
      expect(ok.headers.get('set-cookie')).toMatch(/HttpOnly.*SameSite=Strict/);
      expect(await p.status('GET', '/data')).toBe(200);
      const old = p.cookie;
      expect(await p.status('DELETE', '/session')).toBe(200);
      p.cookie = old;
      expect(await p.status('GET', '/data')).toBe(401);
    });
    it('stops guessing after ten tries, for that visitor only', async () => {
      const guess = (address: string, password: string) =>
        nobody.ask('POST', '/session', { email: 'olive@example.com', password }, { 'x-statewide': '1', 'x-test-address': address });
      for (let i = 0; i < 10; i++) expect((await guess('b', 'nope')).status).toBe(401);
      expect((await guess('b', 'correct horse battery')).status).toBe(429);
      const p = await guess('c', 'correct horse battery');
      expect(p.status).toBe(200);
      nobody.cookie = '';
    });
    it('lets a password link work once, and not when it is old or the password is short', async () => {
      const p = new Person();
      const token = await createPasswordLink(db, 'm2');
      expect(await p.status('POST', '/password', { token, password: 'short' })).toBe(400);
      expect(await p.status('POST', '/password', { token, password: 'long enough now' })).toBe(200);
      expect(await p.status('POST', '/password', { token, password: 'long enough now' })).toBe(400);
      const old = await createPasswordLink(db, 'm2');
      await db.query("update password_links set expires_at = now() - interval '1 minute'");
      expect(await p.status('POST', '/password', { token: old, password: 'long enough now' })).toBe(400);
    });
    it('refuses changes sent from another website', async () => {
      expect((await office.ask('DELETE', '/repairs/r1001', undefined, {})).status).toBe(403);
      expect(await office.repair('r1001')).toBeDefined();
    });
  });

  describe('a manager', () => {
    it('sees only their buildings, without tenants, money, insurance or office notes', async () => {
      const { data, users, me } = await ramon.data();
      expect(me.name).toBe('Ramon Vega');
      expect(users).toEqual([]);
      expect(data.managers.map((m) => m.id)).toEqual(['m1']);
      expect(data.buildings.map((b) => b.id).sort()).toEqual(['b2', 'b3']);
      expect([...data.units, ...data.repairs].every((x) => ['b2', 'b3'].includes(x.buildingId))).toBe(true);
      expect(data.units.every((u) => !u.tenant && !u.phone && !u.notes && u.rent === null && u.leaseEndsOn === null)).toBe(true);
      expect(data.repairs.every((r) => r.cost === null && r.hours === null)).toBe(true);
      expect([data.markKinds, ...data.units.map((u) => u.marks)].every((x) => x === undefined)).toBe(true);
      expect(data.buildings.every((b) => !b.notes)).toBe(true);
      expect([data.policies, data.reminders]).toEqual([[], []]);
    });
    it('sends a request, which can not carry anything only the office decides', async () => {
      const sent = await ramon.ask('POST', '/repairs', request('q1', { status: 'done', doneOn: '2026-12-30', worker: 'Me', cost: 900, hours: 4, finishedOn: '2026-12-30', workDone: 'x', type: 'heat' }));
      const [r] = ((await sent.json()) as Data).repairs;
      expect(r).toMatchObject({ status: 'new', type: '', worker: '', cost: null, hours: null, finishedOn: null, doneOn: null, workDone: '', reportedBy: 'Ramon Vega', approvedBy: '' });
      expect(r.number).toBeGreaterThan(1023);
      expect(await office.repair('q1')).toMatchObject({ title: 'Broken window', cost: null, hours: null });
    });
    it('can send the same request twice without making two', async () => {
      const count = async () => (await office.data()).data.repairs.length;
      const before = await count();
      expect(await ramon.status('POST', '/repairs', request('q1'))).toBe(200);
      expect(await count()).toBe(before);
    });
    it('can not reach other buildings', async () => {
      expect(await ramon.status('POST', '/repairs', request('q2', { buildingId: 'b1', unitId: null }))).toBe(403);
      expect(await ramon.status('POST', '/repairs', request('q3', { unitId: 'b1-2B' }))).toBe(409);
      expect(await ramon.status('PUT', '/repairs/r1019/notes/z1', { on: '2026-12-30', text: 'hi' })).toBe(404);
      expect(await ramon.status('PUT', '/repairs/r1019/manager-says', { says: 'yes' })).toBe(404);
      expect(await ramon.status('PUT', '/repairs/r1019/photos/z1?on=2026-12-30&after=0', JPEG)).toBe(404);
      expect((await office.repair('r1019'))?.buildingId).toBe('b1');
    });
    it('can not do what only the office does', async () => {
      const tries: [string, string, unknown?][] = [
        ['PATCH', '/repairs/q1', { status: 'done', doneOn: '2026-12-30' }], ['DELETE', '/repairs/q1'],
        ['PUT', '/buildings/b2', {}], ['PUT', '/units/b2-402', {}], ['PUT', '/units/b2-402/marks/x1', {}], ['DELETE', '/units/b2-204/marks/k-b2-204-problem'], ['PUT', '/mark-kinds/late', {}], ['PUT', '/policies/p5', {}], ['DELETE', '/policies/p5'],
        ['PUT', '/insurance-updates', {}], ['PUT', '/reminders/d3', {}], ['DELETE', '/reminders/d3'], ['PUT', '/users/m1', {}], ['POST', '/users/o1/link'], ['GET', '/files/x'],
        ['POST', '/repairs/q1/link'], ['DELETE', '/repairs/q1/link'], ['POST', '/users/m1/entry'], ['DELETE', '/users/m2/entry'],
      ];
      for (const [method, url, body] of tries) expect([url, await ramon.status(method, url, body)]).toEqual([url, 403]);
    });
  });

  describe('marks on apartments', () => {
    const unit = async (id = 'b2-402') => (await office.data()).data.units.find((u) => u.id === id)!;
    it('keeps the reason, who wrote it, when, and who lived there', async () => {
      const { tenant } = await unit();
      expect(await office.status('PUT', '/units/b2-402/marks/x1', { kindId: 'problem', reason: 'Loud at night', on: '2026-12-31' })).toBe(200);
      expect((await unit()).marks).toEqual([{ id: 'x1', kindId: 'problem', reason: 'Loud at night', by: 'Olive Office', on: '2026-12-31', tenant }]);
      expect(await office.status('PUT', '/units/b2-402/marks/x2', { kindId: 'problem', reason: ' ', on: '2026-12-31' })).toBe(400);
      expect(await office.status('PUT', '/units/b2-401/marks/x1', { kindId: 'late', reason: 'Other apartment', on: '2026-12-31' })).toBe(409);
    });
    it('comes back as it was after it was taken off by mistake', async () => {
      const before = (await unit()).marks;
      expect(await office.status('DELETE', '/units/b2-402/marks/x1')).toBe(200);
      expect((await unit()).marks).toEqual([]);
      expect(await office.status('PUT', '/units/b2-402/marks/x1', { kindId: 'late', reason: 'From an old screen', on: '2026-12-31' })).toBe(409);
      expect(await office.status('POST', '/units/b2-402/marks/x1/restore')).toBe(200);
      expect((await unit()).marks).toEqual(before);
    });
    it('lets the office add its own kind, and keeps one that is in use', async () => {
      expect(await office.status('PUT', '/mark-kinds/dog', { name: 'Big dog', color: 5 })).toBe(200);
      expect((await office.data()).data.markKinds).toContainEqual({ id: 'dog', name: 'Big dog', color: 5 });
      expect(await office.status('DELETE', '/mark-kinds/problem')).toBe(409);
      expect(await office.status('DELETE', '/mark-kinds/dog')).toBe(200);
      expect((await office.data()).data.markKinds!.some((k) => k.id === 'dog')).toBe(false);
      expect(await office.status('PUT', '/units/b2-402/marks/x3', { kindId: 'dog', reason: 'Too late', on: '2026-12-31' })).toBe(409);
      expect(await office.status('DELETE', '/units/b2-402/marks/x1')).toBe(200);
    });
  });

  describe('a repair from request to approval', () => {
    it('goes through review, back, and to done by the office', async () => {
      expect(await ramon.status('PUT', '/repairs/q1/notes/n10', { on: '2026-12-30', text: 'Glass is taped' })).toBe(200);
      expect(await office.status('PATCH', '/repairs/q1', { worker: 'Manny', status: 'scheduled', scheduledOn: '2026-12-31' })).toBe(200);
      expect(await ramon.status('PUT', '/repairs/q1/manager-says', { says: 'yes' })).toBe(409);
      expect(await office.status('PATCH', '/repairs/q1', { status: 'review', workDone: 'New glass', hours: 1.5, finishedOn: '2026-12-31' })).toBe(200);
      expect(await ramon.status('PUT', '/repairs/q1/manager-says', { says: 'no' })).toBe(200);
      expect(await office.repair('q1')).toMatchObject({ status: 'review', worker: 'Manny', workDone: 'New glass', hours: 1.5, finishedOn: '2026-12-31', managerSays: 'no', notes: [{ text: 'Glass is taped', by: 'Ramon Vega' }] });
      expect(await ramon.status('POST', '/repairs/q1/send-back', { reason: 'x' })).toBe(403);
      expect(await office.status('POST', '/repairs/q1/send-back', { reason: 'It still rattles' })).toBe(200);
      expect(await ramon.repair('q1')).toMatchObject({ status: 'new', scheduledOn: null, sentBack: 'It still rattles', finishedOn: null, managerSays: '' });
      expect(await office.status('PATCH', '/repairs/q1', { status: 'review', workDone: 'New glass, sealed' })).toBe(200);
      expect(await office.repair('q1')).toMatchObject({ status: 'review', sentBack: '' });
      expect(await office.status('PATCH', '/repairs/q1', { status: 'done' })).toBe(400);
      expect(await office.status('PATCH', '/repairs/q1', { status: 'done', doneOn: '2026-12-31', cost: 210.5 })).toBe(200);
      expect(await office.repair('q1')).toMatchObject({ status: 'done', doneOn: '2026-12-31', cost: 210.5, approvedBy: 'Olive Office' });
    });
    it('keeps the type the office gives it, through other changes, until it is emptied', async () => {
      const type = async () => (await office.repair('q1'))?.type;
      expect(await office.status('PATCH', '/repairs/q1', { type: 'door' })).toBe(200);
      expect(await office.status('PATCH', '/repairs/q1', { urgent: true })).toBe(200);
      expect(await type()).toBe('door');
      expect(await office.status('PATCH', '/repairs/q1', { type: 'windows' })).toBe(400);
      expect(await office.status('PATCH', '/repairs/q1', { type: '' })).toBe(200);
      expect(await type()).toBe('');
    });
    it('is closed to the manager once done, and open again if the office reopens it', async () => {
      expect(await ramon.status('PUT', '/repairs/q1/notes/n11', { on: '2026-12-30', text: 'late' })).toBe(403);
      expect(await office.status('PATCH', '/repairs/q1', { status: 'new', doneOn: null })).toBe(200);
      expect(await office.repair('q1')).toMatchObject({ status: 'new', doneOn: null, approvedBy: '' });
      expect(await ramon.status('PUT', '/repairs/q1/notes/n11', { on: '2026-12-30', text: 'again' })).toBe(200);
    });
    it('keeps who changed what, and hides a deleted repair without erasing it', async () => {
      expect(await office.status('DELETE', '/repairs/q1')).toBe(200);
      expect(await office.repair('q1')).toBeUndefined();
      const { rows } = await db.query("select user_id, action, after ->> 'status' as status from changes where record = 'repairs' and record_id = 'q1' order by id");
      expect(rows[0]).toEqual({ user_id: 'm1', action: 'insert', status: 'new' });
      expect(rows.some((r) => r.user_id === 'o1' && r.status === 'done')).toBe(true);
      expect((await db.query("select 1 from repairs where id = 'q1'")).rowCount).toBe(1);
    });
  });

  describe('photos', () => {
    const stored = async () => (await readdir(folder, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).length;
    it('come back only to people who may see that building', async () => {
      await ramon.ask('POST', '/repairs', request('q5'));
      const saved = await ramon.ask('PUT', '/repairs/q5/photos/f1?on=2026-12-30&after=1', JPEG);
      const [r] = ((await saved.json()) as Data).repairs;
      expect(r.photos).toEqual([{ id: 'f1', url: '/api/photos/f1', on: '2026-12-30', after: true }]);
      const got = await office.ask('GET', '/photos/f1');
      expect(got.headers.get('content-type')).toBe('image/jpeg');
      expect(got.headers.get('x-content-type-options')).toBe('nosniff');
      expect(new Uint8Array(await got.arrayBuffer())).toEqual(JPEG);
      const celia = await enter('m2');
      expect(await celia.status('GET', '/photos/f1')).toBe(404);
      expect(await nobody.status('GET', '/photos/f1')).toBe(401);
    });
    it('are stored once when sent twice, and other kinds of files are refused', async () => {
      const before = await stored();
      expect(await ramon.status('PUT', '/repairs/q5/photos/f1?on=2026-12-30&after=1', JPEG)).toBe(200);
      expect(await ramon.status('PUT', '/repairs/q5/photos/f2?on=2026-12-30&after=1', new TextEncoder().encode('<svg onload="x"/>'))).toBe(400);
      expect(await ramon.status('PUT', '/repairs/q5/photos/f3?on=2026-12-30&after=1', PDF)).toBe(400);
      expect(await ramon.status('PUT', '/repairs/q5/photos/f4?on=2026-12-30&after=1', new Uint8Array(11 * 1024 * 1024).fill(0xff))).toBe(413);
      expect(await stored()).toBe(before);
    });
  });

  describe('a link for one job', () => {
    const viaLink = (token: string, method: string, url: string, body?: unknown) => nobody.ask(method, url, body, { 'x-statewide': '1', 'x-job': token });
    const link = async (id: string) => ((await (await office.ask('POST', `/repairs/${id}/link`)).json()) as { url: string }).url;
    const report = { workDone: 'New valve', cost: 41.5, hours: 2.25, worker: 'Pete', on: '2026-12-31' };
    let token: string;

    it('shows the job without the tenant, and opens nothing else', async () => {
      const unit = (await office.data()).data.units.find((u) => u.id === 'b2-402')!;
      expect(unit.tenant && unit.phone).toBeTruthy();
      const url = await link('q5');
      expect(url).toMatch(/^http:\/\/localhost\/#job-[0-9a-f]{32}$/);
      token = url.split('-').pop()!;
      const res = await viaLink(token, 'GET', '/job');
      const seen = await res.text();
      expect(JSON.parse(seen)).toMatchObject({ title: 'Broken window', unit: '402', status: 'new', photos: [{ id: 'f1', on: '2026-12-30', after: true }] });
      for (const secret of [unit.tenant, unit.phone]) expect(seen).not.toContain(secret);
      expect(res.headers.get('set-cookie')).toBeNull();
      expect(new Uint8Array(await (await viaLink(token, 'GET', '/job/photos/f1')).arrayBuffer())).toEqual(JPEG);
      for (const u of ['/data', '/photos/f1', '/imports']) expect([u, (await viaLink(token, 'GET', u)).status]).toEqual([u, 401]);
      expect((await viaLink(token, 'PATCH', '/repairs/q5', { title: 'x' })).status).toBe(401);
      for (const bad of ['', 'x', token.slice(1)]) expect((await viaLink(bad, 'GET', '/job')).status).toBe(401);
    });
    it('keeps a receipt for the office only', async () => {
      const sent = await viaLink(token, 'PUT', '/job/photos/rc1?on=2026-12-31&after=1&receipt=1', JPEG);
      expect(sent.status).toBe(200);
      const job = (await sent.json()) as { photos: { id: string }[] };
      expect(job).toMatchObject({ receiptsSent: 1 });
      expect(job.photos.map((p) => p.id)).not.toContain('rc1');
      expect((await viaLink(token, 'GET', '/job/photos/rc1')).status).toBe(404);
      const seen = await office.repair('q5');
      expect(seen?.receipts).toEqual([{ id: 'rc1', url: '/api/photos/rc1', on: '2026-12-31', after: false, receipt: true }]);
      expect(seen?.photos.map((p) => p.id)).not.toContain('rc1');
      expect(await office.status('GET', '/photos/rc1')).toBe(200);
      expect(await ramon.status('GET', '/photos/f1')).toBe(200);
      expect(await ramon.status('GET', '/photos/rc1')).toBe(404);
      expect(await ramon.repair('q5')).not.toHaveProperty('receipts');
      expect(await ramon.status('PUT', '/repairs/q5/photos/rc2?on=2026-12-31&receipt=1', JPEG)).toBe(403);
    });
    it('can not reach photos of another job', async () => {
      await office.ask('POST', '/repairs', request('q6', { buildingId: 'b1', unitId: null }));
      const other = (await link('q6')).split('-').pop()!;
      expect((await viaLink(other, 'GET', '/job/photos/f1')).status).toBe(404);
    });
    it('takes photos and a report, which can be corrected until the office closes it', async () => {
      const second = (await link('q5')).split('-').pop()!;
      expect((await viaLink(token, 'PUT', '/job/photos/f9?on=2026-12-31&after=1', JPEG)).status).toBe(200);
      expect((await viaLink(token, 'PUT', '/job/photos/f8?on=2026-12-31&after=1', PDF)).status).toBe(400);
      expect((await viaLink(token, 'POST', '/job/report', { ...report, cost: -1 })).status).toBe(400);
      expect((await viaLink(token, 'POST', '/job/report', report)).status).toBe(200);
      expect(await office.repair('q5')).toMatchObject({ status: 'review', workDone: 'New valve', cost: 41.5, hours: 2.25, worker: 'Pete', finishedOn: '2026-12-31' });
      expect((await office.repair('q5'))?.photos).toHaveLength(2);
      expect(await ramon.repair('q5')).toMatchObject({ cost: null, hours: null });
      expect(await office.status('PATCH', '/repairs/q5', { status: 'scheduled' })).toBe(200);
      expect((await office.repair('q5'))?.status).toBe('review');
      await ramon.ask('PUT', '/repairs/q5/manager-says', { says: 'no' });
      expect((await viaLink(second, 'POST', '/job/report', { ...report, hours: 3, worker: '' })).status).toBe(200);
      expect(await office.repair('q5')).toMatchObject({ hours: 3, worker: 'Pete', managerSays: '' });
      await office.ask('PATCH', '/repairs/q5', { status: 'done', doneOn: '2026-12-31' });
      for (const [m, u, b] of [['GET', '/job'], ['POST', '/job/report', report], ['PUT', '/job/photos/f7?on=2026-12-31', JPEG], ['GET', '/job/photos/f1']] as const)
        expect([u, (await viaLink(token, m, u, b)).status]).toEqual([u, 409]);
      expect(await office.status('POST', '/repairs/q5/link')).toBe(409);
    });
    it('stops when the office turns it off, when it is old, and when the repair is deleted', async () => {
      await office.ask('PATCH', '/repairs/q5', { status: 'new', doneOn: null });
      expect((await viaLink(token, 'GET', '/job')).status).toBe(200);
      expect(await office.status('DELETE', '/repairs/q5/link')).toBe(200);
      expect((await viaLink(token, 'GET', '/job')).status).toBe(401);
      const old = (await link('q5')).split('-').pop()!;
      await db.query("update links set expires_at = now() - interval '1 minute' where repair_id = 'q5'");
      expect((await viaLink(old, 'GET', '/job')).status).toBe(401);
      const other = (await link('q6')).split('-').pop()!;
      await office.ask('DELETE', '/repairs/q6');
      expect((await viaLink(other, 'GET', '/job')).status).toBe(401);
      expect(await office.status('POST', '/repairs/q6/link')).toBe(404);
    });
  });

  describe('insurance', () => {
    const policy = (more: Partial<Omit<Policy, 'files'>> & { renews?: string; files?: string[] } = {}) => ({
      buildingId: 'b1', kind: 'Liability', company: 'Keystone', policyNumber: '1', contact: '', premium: 10.25, limit: 2_000_000, deductible: null,
      startsOn: '2027-01-22', endsOn: '2028-01-22', renewedById: null, renewalStartedOn: null, closedOn: null, notes: '', files: [], ...more,
    });
    const find = async (id: string) => (await office.data()).data.policies.find((p) => p.id === id);
    it('renews a policy once, and keeps the old one', async () => {
      expect(await office.status('PUT', '/policies/new1', policy({ renews: 'p4' }))).toBe(200);
      expect((await find('p4'))?.renewedById).toBe('new1');
      expect(await office.status('PUT', '/policies/new2', policy({ renews: 'p4' }))).toBe(409);
      expect(await find('new2')).toBeUndefined();
      expect(await office.status('PUT', '/policies/new3', policy({ endsOn: '2020-01-01' }))).toBe(400);
    });
    it('keeps what the paper covers, also when an older page saves without it', async () => {
      const covers = [{ name: 'Building', amount: 4_200_000, covered: true, more: 'Deductible $10,000' }, { name: 'Flood', amount: null, covered: false }];
      const caveats = ['No cover for theft after 60 days empty.'];
      expect(await office.status('PUT', '/policies/new1', policy({ insured: 'Example LLC', lender: 'Example Bank', covers, caveats }))).toBe(200);
      expect(await office.status('PUT', '/policies/new1', policy({ notes: 'Later' }))).toBe(200);
      expect(await find('new1')).toMatchObject({ insured: 'Example LLC', lender: 'Example Bank', covers, caveats, notes: 'Later' });
    });
    it('keeps who gets the updates, for the office only', async () => {
      const updates = { before: [60, 7], people: [{ id: 'x1', name: 'Olive', email: 'olive@example.com', phone: '', by: 'email' }] };
      expect(await office.status('PUT', '/insurance-updates', updates)).toBe(200);
      expect(await office.status('PUT', '/insurance-updates', { ...updates, people: [{ ...updates.people[0], by: 'text' }] })).toBe(400);
      expect((await office.data()).data.updates).toEqual(updates);
      expect((await ramon.data()).data.updates).toBeUndefined();
    });
    it('holds papers that only the office can open', async () => {
      expect(await office.status('PUT', '/policies/new1/files/d1?on=2026-12-30&name=Policy%202027.pdf', PDF)).toBe(200);
      expect((await find('new1'))?.files).toEqual([{ id: 'd1', name: 'Policy 2027.pdf', url: '/api/files/d1', on: '2026-12-30' }]);
      expect((await office.ask('GET', '/files/d1')).headers.get('content-type')).toBe('application/pdf');
      expect(await ramon.status('GET', '/files/d1')).toBe(403);
      expect(await office.status('PUT', '/policies/new1', policy({ files: [] }))).toBe(200);
      expect(await office.status('GET', '/files/d1')).toBe(404);
    });
    it('wakes the old policy up again when its renewal is deleted', async () => {
      expect(await office.status('DELETE', '/policies/new1')).toBe(200);
      expect((await find('p4'))?.renewedById).toBeNull();
    });
  });

  describe('buildings and people', () => {
    it('matches apartments to the list, but keeps one with repairs', async () => {
      const units = (labels: string[]) => ({ code: '9', name: 'Juniper', address: 'x', notes: '', color: 1, units: labels.map((label) => ({ id: `new-${label}`, label })) });
      const labels = async () => (await office.data()).data.units.filter((u) => u.buildingId === 'b3').map((u) => u.label);
      expect(await office.status('PUT', '/buildings/b3', units(['1A', '3C']))).toBe(200);
      expect(await labels()).toEqual(['1A', '1B', '2A', '2B', '3C']);
      expect(await office.status('PUT', '/buildings/b3', units(['1A', '1B', '2A', '2B']))).toBe(200);
      expect(await labels()).toEqual(['1A', '1B', '2A', '2B']);
    });
    it('remembers the last tenant', async () => {
      const unit = { tenant: 'New Person', phone: '', notes: '', rent: 1999.5, leaseEndsOn: '2027-12-31' };
      const before = (await office.data()).data.units.find((u) => u.id === 'b2-101')!.tenant;
      expect(await office.status('PUT', '/units/b2-101', unit)).toBe(200);
      const { rows } = await db.query("select before ->> 'tenant' as was, after ->> 'tenant' as now from changes where record_id = 'b2-101' and action = 'update'");
      expect(rows).toEqual([{ was: before, now: 'New Person' }]);
    });
    it('lets the office add a manager, and shut one out at once', async () => {
      const person = { name: 'Nora New', email: 'nora@example.com', role: 'manager', buildingIds: ['b1'], active: true };
      expect(await office.status('PUT', '/users/u9', person)).toBe(200);
      expect(await office.status('PUT', '/users/u10', { ...person, email: 'NORA@example.com' })).toBe(409);
      const { url } = (await (await office.ask('POST', '/users/u9/link')).json()) as { url: string };
      expect(url).toMatch(/^http:\/\/localhost\/#password-[0-9a-f]{64}$/);
      const nora = new Person();
      expect(await nora.status('POST', '/password', { token: url.split('-').pop(), password: 'long enough now' })).toBe(200);
      expect((await nora.data()).data.buildings.map((b) => b.id)).toEqual(['b1']);
      expect(await office.status('PUT', '/users/u9', { ...person, active: false })).toBe(200);
      expect(await nora.status('GET', '/data')).toBe(401);
      expect(await nora.status('POST', '/session', { email: 'nora@example.com', password: 'long enough now' })).toBe(401);
      expect(await office.status('PUT', '/users/o1', { ...person, email: 'olive@example.com', role: 'office', active: false })).toBe(400);
    });
  });
  describe('a personal link for a manager', () => {
    const person = { name: 'Lee Link', email: '', phone: '555-0100', role: 'manager', buildingIds: ['b1'], active: true };
    const entry = async (id: string) => ((await (await office.ask('POST', `/users/${id}/entry`)).json()) as { url: string }).url.split('-').pop()!;
    const open = async (token: string, p = new Person()) => ({ p, status: await p.status('POST', '/session/link', { token, open: true }) });
    const look = async (token: string, p = new Person()) => {
      const res = await p.ask('POST', '/session/link', { token, open: false });
      return res.ok ? ((await res.json()) as { state: string; name?: string }) : res.status;
    };

    it('opens only that manager\u2019s buildings, on the first phone only, without an email or password', async () => {
      expect(await office.status('PUT', '/users/u20', person)).toBe(200);
      expect(await office.status('PUT', '/users/u21', { ...person, name: 'No Email Either' })).toBe(200);
      expect(await office.status('PUT', '/users/u22', { ...person, role: 'office' })).toBe(400);
      expect(await office.status('POST', '/users/u20/link')).toBe(400);
      const token = await entry('u20');
      // A messaging app that shows a preview only looks.
      for (let i = 0; i < 2; i++) expect(await look(token)).toEqual({ state: 'ready', name: 'Lee Link' });
      const { p, status } = await open(token);
      expect(status).toBe(200);
      const seen = await p.data();
      expect(seen.me).toMatchObject({ name: 'Lee Link', phone: '555-0100', role: 'manager' });
      expect(seen.data.buildings.map((b) => b.id)).toEqual(['b1']);
      expect((await open(token)).status).toBe(401);
      expect(await look(token)).toBe(401);
      // The same phone can use its old link for as long as it likes.
      expect(await look(token, p)).toEqual({ state: 'in' });
      expect(await new Person().status('POST', '/session', { email: '', password: 'anything at all' })).toBe(401);
    });
    it('stays with one of two phones that open it at the same moment', async () => {
      const token = await entry('u21');
      expect((await Promise.all([open(token), open(token), open(token)])).map((x) => x.status).sort()).toEqual([200, 401, 401]);
    });
    it('moves to a new phone once the new link is opened, and not before', async () => {
      const { p: old } = await open(await entry('u20'));
      const unused = await entry('u20');
      const token = await entry('u20');
      expect(await old.status('GET', '/data')).toBe(200);
      expect((await open(unused)).status).toBe(401);
      const { p } = await open(token);
      expect(await p.status('GET', '/data')).toBe(200);
      expect(await old.status('GET', '/data')).toBe(401);
    });
    it('is used up when their own phone opens a new one, so it can not be passed on', async () => {
      const { p } = await open(await entry('u20'));
      const token = await entry('u20');
      expect(await look(token, p)).toEqual({ state: 'in' });
      expect((await open(token)).status).toBe(401);
      expect(await p.status('GET', '/data')).toBe(200);
    });
    it('ends when nobody opens it for a week', async () => {
      const token = await entry('u20');
      await db.query("update links set expires_at = now() - interval '1 minute' where user_id = 'u20' and used_at is null");
      expect((await open(token)).status).toBe(401);
    });
    it('gives the phone a second way in for its home screen, which leaves with the phone', async () => {
      const home = async (p: Person) => ((await (await p.ask('POST', '/session/home-link')).json()) as { url: string }).url.split('-').pop()!;
      const { p } = await open(await entry('u20'));
      const token = await home(p);
      expect(await look(token, p)).toEqual({ state: 'in' });
      const { p: icon, status } = await open(token);
      expect(status).toBe(200);
      expect([await p.status('GET', '/data'), await icon.status('GET', '/data')]).toEqual([200, 200]);
      expect(await look(token, icon)).toEqual({ state: 'in' });
      expect((await open(token)).status).toBe(401);
      const { p: second } = await open(await home(p));
      expect([await icon.status('GET', '/data'), await second.status('GET', '/data')]).toEqual([401, 200]);
      const left = await home(p);
      const { p: newPhone } = await open(await entry('u20'));
      expect([await p.status('GET', '/data'), await second.status('GET', '/data'), await newPhone.status('GET', '/data')]).toEqual([401, 401, 200]);
      expect((await open(left)).status).toBe(401);
      expect(await office.status('POST', '/session/home-link')).toBe(403);
    });
    it('keeps the phone signed in for a year from the last visit', async () => {
      const { p } = await open(await entry('u20'));
      await db.query("update sessions set expires_at = now() + interval '40 days' where user_id = 'u20'");
      expect((await p.ask('GET', '/data')).headers.get('set-cookie')).toContain('Max-Age=31536000');
      expect((await p.ask('GET', '/data')).headers.get('set-cookie')).toBeNull();
    });
    it('stops at once when turned off, also on devices already in', async () => {
      const { p } = await open(await entry('u20'));
      const token = await entry('u20');
      expect(await office.status('DELETE', '/users/u20/entry')).toBe(200);
      expect(await p.status('GET', '/data')).toBe(401);
      expect((await open(token)).status).toBe(401);
    });
    it('never opens the office', async () => {
      expect(await office.status('POST', '/users/o1/entry')).toBe(404);
      expect(await office.status('POST', '/session/link', { token: await entry('u20'), open: true })).toBe(409);
      expect((await office.data()).me.role).toBe('office');
      const { p } = await open(await entry('u20'));
      const token = await entry('u20');
      expect(await office.status('PUT', '/users/u20', { ...person, email: 'lee@example.com', role: 'office' })).toBe(200);
      expect(await p.status('GET', '/data')).toBe(401);
      expect((await open(token)).status).toBe(401);
    });
  });

  describe('the person who picks the workers', () => {
    let sam: Person;
    it('sees only passed-on jobs, with the tenant to call and nothing else from the office', async () => {
      expect(await office.status('PUT', '/users/d1', { name: 'Sam Sender', email: '', phone: '', role: 'dispatcher', buildingIds: [], active: true })).toBe(200);
      const { url } = (await (await office.ask('POST', '/users/d1/entry')).json()) as { url: string };
      sam = new Person();
      expect(await sam.status('POST', '/session/link', { token: url.split('-').pop(), open: true })).toBe(200);
      await office.ask('POST', '/repairs', request('w1'));
      expect(await sam.repair('w1')).toBeUndefined();
      expect(await sam.status('PATCH', '/repairs/w1', { worker: 'Pete' })).toBe(404);
      await office.ask('PATCH', '/repairs/w1', { status: 'scheduled' });
      const { data, users } = await sam.data();
      expect(data.repairs.length).toBeGreaterThan(0);
      const open = data.repairs.filter((r) => r.status !== 'done');
      expect(open.every((r) => ['scheduled', 'review'].includes(r.status))).toBe(true);
      const closed = data.repairs.filter((r) => r.status === 'done');
      const month = Date.now() - 31 * 86_400_000;
      expect(closed.length).toBeGreaterThan(0);
      expect(closed.every((r) => r.worker && Date.parse(r.doneOn!) >= month && !r.photos.length && !r.notes.length && !r.receipts)).toBe(true);
      expect(data.units.filter((u) => !open.some((r) => r.unitId === u.id)).every((u) => !u.tenant && !u.phone)).toBe(true);
      expect(await sam.status('PATCH', `/repairs/${closed[0].id}`, { worker: 'Pete' })).toBe(404);
      const places = new Set(data.repairs.map((r) => r.unitId));
      expect([data.markKinds, ...data.units.map((u) => u.marks)].every((x) => x === undefined)).toBe(true);
      expect(data.units.every((u) => places.has(u.id) && u.rent === null && !u.notes && u.leaseEndsOn === null)).toBe(true);
      expect(data.units.find((u) => u.id === 'b2-402')?.phone).toBeTruthy();
      expect(data.buildings.every((b) => !b.notes)).toBe(true);
      expect(data.managers.flatMap((m) => m.buildingIds).every((b) => data.buildings.some((x) => x.id === b))).toBe(true);
      expect([users, [], data.policies, data.reminders, data.dispatchers]).toEqual([[], [], [], [], []]);
      expect((await office.data()).data.dispatchers).toContainEqual({ id: 'd1', name: 'Sam Sender', phone: '' });
    });
    it('gives the job to someone on the list, or to someone else', async () => {
      expect(await sam.status('PUT', '/workers/k1', { name: 'Pete', phone: '555-0111', email: '' })).toBe(200);
      expect((await office.data()).data.workers).toContainEqual({ id: 'k1', name: 'Pete', phone: '555-0111', email: '' });
      expect(await sam.status('PATCH', '/repairs/w1', { worker: 'Pete', workerPhone: '555-0111', scheduledOn: '2027-01-02', toldOn: '2026-12-31' })).toBe(200);
      expect(await office.repair('w1')).toMatchObject({ status: 'scheduled', worker: 'Pete', workerPhone: '555-0111', scheduledOn: '2027-01-02', toldOn: '2026-12-31' });
      expect(await ramon.repair('w1')).toMatchObject({ worker: 'Pete', workerPhone: '', toldOn: null });
      expect(await sam.status('PATCH', '/repairs/w1', { worker: 'Someone Once' })).toBe(200);
      expect(await office.repair('w1')).toMatchObject({ worker: 'Someone Once', workerPhone: '', toldOn: null });
      expect(await sam.status('DELETE', '/workers/k1')).toBe(200);
      expect((await sam.data()).data.workers!.some((w) => w.id === 'k1')).toBe(false);
      expect((await sam.ask('POST', '/repairs/w1/link')).status).toBe(200);
      expect(await sam.status('PUT', '/repairs/w1/photos/w1p?on=2026-12-31', JPEG)).toBe(200);
      expect(await sam.status('GET', '/photos/w1p')).toBe(200);
      expect(await sam.status('PUT', '/repairs/w1/photos/w1r?on=2026-12-31&receipt=1', JPEG)).toBe(200);
      expect(await sam.status('GET', '/photos/w1r')).toBe(404);
      expect(await sam.repair('w1')).not.toHaveProperty('receipts');
      expect((await office.repair('w1'))?.receipts).toHaveLength(1);
    });
    it('puts a job away and brings it back, and the office keeps seeing it', async () => {
      expect(await sam.status('PATCH', '/repairs/w1', { putAwayOn: '2026-12-31' })).toBe(200);
      expect(await office.repair('w1')).toMatchObject({ status: 'scheduled', worker: 'Someone Once', putAwayOn: '2026-12-31' });
      expect((await ramon.repair('w1'))!.putAwayOn).toBeNull();
      expect(await sam.status('PATCH', '/repairs/w1', { putAwayOn: null })).toBe(200);
      expect((await office.repair('w1'))!.putAwayOn).toBeNull();
      // Another worker brings it back too.
      expect(await sam.status('PATCH', '/repairs/w1', { putAwayOn: '2026-12-31' })).toBe(200);
      expect(await office.status('PATCH', '/repairs/w1', { worker: 'Pete' })).toBe(200);
      expect(await sam.repair('w1')).toMatchObject({ worker: 'Pete', putAwayOn: null });
      expect(await office.status('PATCH', '/repairs/w1', { worker: 'Someone Once' })).toBe(200);
    });
    it('reports for a worker who only calls, but can not close or change the request', async () => {
      const report = { status: 'review', worker: 'Someone Once', workDone: 'New glass', cost: 20, hours: 1, finishedOn: '2026-12-31' };
      for (const no of [{ status: 'done', doneOn: '2026-12-31' }, { status: 'new' }, { title: 'x' }, { ...report, type: 'door' }]) expect(await sam.status('PATCH', '/repairs/w1', no)).toBe(403);
      expect(await sam.status('PATCH', '/repairs/w1', { cost: -1 })).toBe(400);
      expect(await sam.status('PATCH', '/repairs/w1', report)).toBe(200);
      expect(await office.repair('w1')).toMatchObject(report);
      const tries: [string, string, unknown?][] = [
        ['POST', '/repairs', request('w2')], ['PUT', '/repairs/w1/manager-says', { says: 'yes' }], ['POST', '/repairs/w1/send-back', { reason: 'x' }], ['DELETE', '/repairs/w1'],
        ['PUT', '/units/b2-402', {}], ['PUT', '/units/b2-402/marks/x1', {}], ['PUT', '/mark-kinds/late', {}], ['PUT', '/users/d1', {}], ['POST', '/users/m1/entry'], ['GET', '/files/x'], ['GET', '/imports'],
      ];
      for (const [method, url, b] of tries) expect([url, await sam.status(method, url, b)]).toEqual([url, 403]);
      for (const [method, url] of [['PUT', '/workers/k2'], ['DELETE', '/workers/k1'], ['POST', '/repairs/w1/link'], ['DELETE', '/repairs/w1/link']]) expect([url, await ramon.status(method, url, { name: 'x', phone: '', email: '' })]).toEqual([url, 403]);
      await office.ask('POST', '/repairs/w1/send-back', { reason: 'Still loose' });
      expect(await office.repair('w1')).toMatchObject({ status: 'new', worker: '', workerPhone: '', toldOn: null });
      expect(await sam.status('GET', '/photos/w1p')).toBe(404);
    });
  });

  describe('the owner', () => {
    const as = (id: string) => ({ 'x-statewide': '1', 'x-view-as': id });
    const view = async (p: Person, id: string) => (await (await p.ask('GET', '/data', undefined, as(id))).json()) as { me: User; viewedBy: { id: string; name: string } | null; users: User[]; data: Data };
    it('is the only one who can look as someone else, and sees exactly what they see', async () => {
      expect((await office.ask('GET', '/data', undefined, as('m1'))).status).toBe(403);
      expect((await ramon.ask('GET', '/data', undefined, as('o1'))).status).toBe(403);
      await db.query("update users set owner = true where id = 'o1'");
      const seen = await view(office, 'm1');
      expect(seen.data).toEqual((await ramon.data()).data);
      expect(seen).toMatchObject({ me: { id: 'm1', role: 'manager', owner: false }, viewedBy: { id: 'o1', name: 'Olive Office' } });
      expect((await office.data()) as unknown).toMatchObject({ me: { id: 'o1', owner: true }, viewedBy: null });
      expect((await office.ask('GET', '/data', undefined, as('nobody'))).status).toBe(404);
    });
    it('has that person\u2019s rights meanwhile, under their own name', async () => {
      expect((await office.ask('DELETE', '/repairs/w1', undefined, as('m1'))).status).toBe(403);
      expect((await office.ask('POST', '/repairs', request('v1', { buildingId: 'b1', unitId: null }), as('m1'))).status).toBe(403);
      expect((await office.ask('POST', '/repairs', request('v1'), as('m1'))).status).toBe(200);
      expect((await office.repair('v1'))?.reportedBy).toBe('Olive Office');
      expect((await office.ask('POST', '/session/home-link', undefined, as('m1'))).status).toBe(403);
    });
    it('can not be made or taken over from inside the app', async () => {
      const maya = { name: 'Maya May', email: 'maya@example.com', role: 'office', buildingIds: [], active: true, opensOn: 'check', owner: true };
      expect(await office.status('PUT', '/users/o2', maya)).toBe(200);
      const p = await enter('o2');
      expect((await p.data()).me).toMatchObject({ owner: false, opensOn: 'check' });
      expect(await p.status('POST', '/users/o1/link')).toBe(403);
      expect(await p.status('PUT', '/users/o1', { ...maya, email: 'mine@example.com' })).toBe(403);
      expect((await p.ask('GET', '/data', undefined, as('m1'))).status).toBe(403);
      expect(await office.status('POST', '/users/o1/link')).toBe(200);
    });
  });
  describe('nothing gets lost, doubled or filed wrong', () => {
    const jpeg = (n: number) => Uint8Array.from([...JPEG, n]);
    const linkFor = async (id: string) => ((await (await office.ask('POST', `/repairs/${id}/link`)).json()) as { url: string }).url.split('#job-')[1];
    const viaJob = (token: string, method: string, url: string, body?: unknown) => nobody.ask(method, url, body, { 'x-statewide': '1', 'x-job': token });
    const report = { workDone: 'New washer', cost: 80, hours: 2, worker: '', on: '2026-12-30' };

    it('keeps one report when it is sent again, with what was corrected and each photo once', async () => {
      for (let i = 0; i < 2; i++) {
        expect(await ramon.status('POST', '/repairs', request('n1', i ? { title: 'Broken door', unitId: 'b2-401' } : {}))).toBe(200);
        expect(await ramon.status('PUT', '/repairs/n1/photos/n1p?on=2026-12-30', jpeg(1))).toBe(200);
      }
      expect(await office.repair('n1')).toMatchObject({ title: 'Broken door', unitId: 'b2-401', photos: [{ id: 'n1p' }] });
      expect(await office.status('POST', '/repairs', request('n1'))).toBe(409);
      await office.ask('PATCH', '/repairs/n1', { status: 'scheduled' });
      expect(await ramon.status('POST', '/repairs', request('n1', { title: 'Too late' }))).toBe(200);
      expect((await office.repair('n1'))?.title).toBe('Broken door');
    });
    it('stops the first worker\u2019s link when the job goes to another, but not when a name is corrected', async () => {
      await office.ask('PATCH', '/repairs/n1', { worker: 'Jose Perez', workerPhone: '(818) 555-0101' });
      const first = await linkFor('n1');
      await office.ask('PATCH', '/repairs/n1', { worker: 'Jos\u00e9 P\u00e9rez Jr', workerPhone: '(818) 555-0101' });
      expect((await viaJob(first, 'GET', '/job')).status).toBe(200);
      await office.ask('PATCH', '/repairs/n1', { worker: 'Ana Cruz', workerPhone: '(818) 555-0202' });
      expect((await viaJob(first, 'POST', '/job/report', report)).status).toBe(401);
      expect(await office.repair('n1')).toMatchObject({ status: 'scheduled', worker: 'Ana Cruz', workDone: '' });
    });
    it('tells the office why a worker can not finish yet, until that changes', async () => {
      const token = await linkFor('n1');
      expect((await viaJob(token, 'POST', '/job/stuck', { reason: 'Part is missing', on: '2026-12-30', note: 'n1s' })).status).toBe(200);
      expect(await office.repair('n1')).toMatchObject({ stuck: 'Part is missing', status: 'scheduled', notes: [{ text: 'Not finished yet: Part is missing', by: 'Ana Cruz' }] });
      await office.ask('PATCH', '/repairs/n1', { urgent: true });
      expect((await office.repair('n1'))?.stuck).toBe('Part is missing');
      await office.ask('PATCH', '/repairs/n1', { scheduledOn: '2027-01-05' });
      expect((await office.repair('n1'))?.stuck).toBe('');
    });
    it('keeps the first visit and its cost when the work has to be done again', async () => {
      const token = await linkFor('n1');
      expect((await viaJob(token, 'POST', '/job/report', report)).status).toBe(200);
      for (let i = 0; i < 2; i++) expect(await office.status('POST', '/repairs/n1/send-back', { reason: 'Still drips' })).toBe(200);
      expect(await office.repair('n1')).toMatchObject({ workDone: '', cost: null, earlier: [{ worker: 'Ana Cruz', workDone: 'New washer', cost: 80, hours: 2, why: 'Still drips', on: '2026-12-30' }] });
      expect((await office.repair('n1'))?.earlier).toHaveLength(1);
      expect(JSON.stringify((await ramon.repair('n1'))?.earlier)).toContain('"cost":null');
      // Sent back by mistake.
      await office.ask('PATCH', '/repairs/n1', { status: 'review', worker: 'Ana Cruz', workDone: 'New washer', cost: 80, hours: 2 });
      expect(await office.repair('n1')).toMatchObject({ status: 'review', earlier: [], cost: 80 });
      await office.ask('PATCH', '/repairs/n1', { status: 'done', doneOn: '2026-12-31' });
      await office.ask('PATCH', '/repairs/n1', { status: 'review', doneOn: null });
      expect(await office.repair('n1')).toMatchObject({ status: 'review', earlier: [], cost: 80 });
      await office.ask('PATCH', '/repairs/n1', { status: 'done', doneOn: '2026-12-31' });
      await office.ask('PATCH', '/repairs/n1', { status: 'new', doneOn: null });
      expect(await office.repair('n1')).toMatchObject({ status: 'new', cost: null, worker: '', earlier: [{ cost: 80 }] });
    });
    it('does not let an old screen undo what someone else just did', async () => {
      const before = await office.repair('n1');
      await office.ask('PATCH', '/repairs/n1', { status: 'scheduled', worker: 'Ana Cruz' });
      expect(await office.status('PATCH', '/repairs/n1', { worker: 'Bo Li', was: { worker: before!.worker } })).toBe(409);
      expect(await office.status('PATCH', '/repairs/n1', { title: 'Front door', was: { title: before!.title } })).toBe(200);
      expect(await office.repair('n1')).toMatchObject({ worker: 'Ana Cruz', title: 'Front door' });
      await office.ask('PATCH', '/repairs/n1', { status: 'done', doneOn: '2026-12-31' });
      expect(await office.status('PATCH', '/repairs/n1', { status: 'scheduled', was: { status: 'new' } })).toBe(409);
      const was = (await office.data()).data.units.find((u) => u.id === 'b2-401')!;
      await office.ask('PUT', '/units/b2-401', { ...was, phone: '818 555 0199' });
      expect(await office.status('PUT', '/units/b2-401', { ...was, notes: 'Has a dog', was })).toBe(200);
      expect((await office.data()).data.units.find((u) => u.id === 'b2-401')).toMatchObject({ phone: '818 555 0199', notes: 'Has a dog' });
      expect(await office.status('PUT', '/units/b2-401', { ...was, phone: '1', was })).toBe(409);
      const b = (await office.data()).data.buildings.find((x) => x.id === 'b2')!;
      const units = (await office.data()).data.units.filter((u) => u.buildingId === 'b2').map(({ id, label }) => ({ id, label }));
      const seen = { ...b, units: units.map((u) => u.label) };
      await office.ask('PUT', '/buildings/b2', { ...b, units: [...units, { id: 'b2-new', label: '998' }] });
      await office.ask('PUT', '/buildings/b2', { ...b, notes: 'New gate code', units, was: seen });
      expect((await office.data()).data.units.some((u) => u.label === '998')).toBe(true);
    });
    it('moves a request that was sent in for the wrong apartment', async () => {
      await ramon.ask('POST', '/repairs', request('n2'));
      await ramon.ask('PUT', '/repairs/n2/photos/n2p?on=2026-12-30', jpeg(2));
      expect(await office.status('PATCH', '/repairs/n2', { buildingId: 'b3', unitId: 'b2-402' })).toBe(409);
      expect(await office.status('PATCH', '/repairs/n2', { buildingId: 'b3', unitId: 'b3-1A' })).toBe(200);
      expect(await office.repair('n2')).toMatchObject({ buildingId: 'b3', unitId: 'b3-1A', photos: [{ id: 'n2p' }] });
      expect(await ramon.status('PATCH', '/repairs/n2', { unitId: 'b3-1B' })).toBe(403);
    });
    it('remembers who lived there, for the office only', async () => {
      const home = async (p: Person) => (await p.data()).data.units.find((u) => u.id === 'b2-402')!;
      const u = await home(office);
      await office.ask('PUT', '/units/b2-402', { ...u, tenant: 'Dana Whitfield', phone: '' });
      await ramon.ask('POST', '/repairs', request('n3'));
      await office.ask('PUT', '/units/b2-402', { ...u, tenant: 'Dana Whitfeild', phone: '' });
      const past = (await home(office)).past!.length;
      await office.ask('PUT', '/units/b2-402', { ...u, tenant: 'Omar Reyes', phone: '' });
      expect((await home(office)).past).toHaveLength(past + 1);
      expect((await home(office)).past![0].name).toBe('Dana Whitfeild');
      expect((await office.repair('n3'))?.tenant).toBe('Dana Whitfield');
      expect(JSON.stringify(await ramon.data())).not.toMatch(/Whitf/);
    });
    it('gives a corrected phone number to the jobs that worker still has', async () => {
      await office.ask('PUT', '/workers/n9', { name: 'Bo Li', phone: '818 555 0100', email: '' });
      await office.ask('PATCH', '/repairs/n3', { status: 'scheduled', worker: 'Bo Li', workerPhone: '818 555 0100' });
      const token = await linkFor('n3');
      await office.ask('PUT', '/workers/n9', { name: 'Robert Lee', phone: '818 555 0111', email: '' });
      expect(await office.repair('n3')).toMatchObject({ worker: 'Robert Lee', workerPhone: '818 555 0111' });
      expect((await viaJob(token, 'GET', '/job')).status).toBe(200);
      expect(await office.status('PUT', '/workers/n9', { name: 'Robert Lee', phone: 'abc 12', email: '' })).toBe(400);
    });
    it('lets a manager take back a request until the office acts on it', async () => {
      await ramon.ask('POST', '/repairs', request('n5'));
      const celia = await enter('m2');
      expect(await celia.status('POST', '/repairs/n5/cancel')).toBe(404);
      for (let i = 0; i < 2; i++) expect(await ramon.status('POST', '/repairs/n5/cancel')).toBe(200);
      expect(await office.repair('n5')).toBeUndefined();
      expect((await db.query("select user_id from changes where record_id = 'n5' and after ->> 'deleted_at' is not null")).rows[0].user_id).toBe('m1');
      expect(await ramon.status('POST', '/repairs/n3/cancel')).toBe(409);
    });
    it('keeps the language each person picks, also while the owner looks at another view', async () => {
      expect(await ramon.status('PUT', '/me/language', { language: 'es' })).toBe(200);
      expect(await ramon.status('PUT', '/me/language', { language: 'fr' })).toBe(400);
      expect([(await ramon.data()).me.language, (await office.data()).me.language]).toEqual(['es', '']);
    });
    it('tells the manager who took an urgent request, and only the office can take it', async () => {
      await ramon.ask('POST', '/repairs', request('n6', { urgent: true }));
      expect((await office.repair('n6'))!.seenBy).toBe('');
      expect(await ramon.status('POST', '/repairs/n6/seen')).toBe(403);
      expect(await office.status('POST', '/repairs/n6/seen')).toBe(200);
      expect((await ramon.repair('n6'))!.seenBy).toBe('Olive Office');
      await office.ask('POST', '/repairs', request('n7', { urgent: true }));
      expect((await office.repair('n7'))!.seenBy).toBe('Olive Office');
    });
    it('keeps who did not pick up for the whole office, and not for managers', async () => {
      expect(await ramon.status('PUT', '/managers/m1/missed')).toBe(403);
      expect(await office.status('PUT', '/managers/nobody/missed')).toBe(404);
      expect(await office.status('PUT', '/managers/m1/missed')).toBe(200);
      const at = (await office.data()).data.managers.find((m) => m.id === 'm1')!.missedAt!;
      expect(Date.now() - Date.parse(at)).toBeLessThan(60_000);
      expect((await ramon.data()).data.managers[0]).not.toHaveProperty('missedAt');
    });
    it('refuses a year or a cost that can only be a slip', async () => {
      expect(await ramon.status('POST', '/repairs', request('n4', { reportedOn: '0202-12-30' }))).toBe(400);
      expect(await office.status('PATCH', '/repairs/n3', { cost: 99_999_999 })).toBe(400);
      expect(await office.status('PATCH', '/repairs/n3', { hours: 5000 })).toBe(400);
    });
  });

  describe('files from Yardi', () => {
    const file = (rows: string) => new TextEncoder().encode(`Prop Code,Name,Unit,Resident,Rent\n${rows}`);
    const add = async (rows: string) => ((await (await office.ask('POST', '/imports?name=roll.csv', file(rows))).json()) as { id: string }).id;
    const open = async (id: string) => (await (await office.ask('GET', `/imports/${id}`)).json()) as ImportReview;
    const unit = async (id: string) => (await office.data()).data.units.find((u) => u.id === id);
    let id = '';

    it('asks for the columns the first time only', async () => {
      id = await add('673,Pico,101,Somebody New,2000\n673,Pico,999,Extra,1\n700,Brand New,1,A,900\n');
      const first = await open(id);
      expect(first).toMatchObject({ confirmed: false, changes: [], columns: { property: 0, unit: 2, tenant: 3, rent: 4 } });
      expect(await office.status('POST', `/imports/${id}/approve`, { changes: [] })).toBe(400);
      expect(await office.status('PUT', `/imports/${id}/columns`, { headingRow: 0, columns: {}, property: '' })).toBe(400);
      const res = await office.ask('PUT', `/imports/${id}/columns`, { headingRow: 0, columns: { ...first.columns, building: 1 }, property: '' });
      const now = (await res.json()) as ImportReview;
      expect(now.confirmed).toBe(true);
      expect(now.changes.filter((c) => c.kind !== 'missing').map((c) => [c.kind, c.buildingName, c.label])).toEqual([['changed', 'Pico Terrace', '101'], ['unit', 'Pico Terrace', '999'], ['building', 'Brand New', '']]);
      expect(now.changes.filter((c) => c.kind === 'missing')).toHaveLength(14);
    });
    it('saves only what was ticked, touches nothing else, and wipes the file', async () => {
      const before = (await office.data()).data;
      const { changes } = await open(id);
      const pick = changes.filter((c) => c.kind === 'changed' || c.kind === 'building').map((c) => c.id);
      expect(await office.status('POST', `/imports/${id}/approve`, { changes: [changes.find((c) => c.kind === 'missing')!.id] })).toBe(409);
      expect(await (await office.ask('POST', `/imports/${id}/approve`, { changes: pick })).json()).toEqual({ saved: 2 });
      const { data } = await office.data();
      expect(await unit('b4-101')).toMatchObject({ tenant: 'Somebody New', rent: 2000, phone: '' });
      expect(data.units.some((u) => u.label === '999')).toBe(false);
      expect(data.buildings.find((b) => b.name === 'Brand New')?.code).toBe('700');
      expect([data.repairs, data.policies, data.reminders]).toEqual([before.repairs, before.policies, before.reminders]);
      expect(data.units.length).toBe(before.units.length + 1);
      expect((await db.query('select content from imports where id = $1', [id])).rows).toEqual([{ content: null }]);
      expect(await office.status('GET', `/imports/${id}`)).toBe(409);
    });
    it('does not save over something the office changed in the meantime', async () => {
      const next = await add('673,Pico,102,Another,2100\n');
      const seen = (await open(next)).changes.filter((c) => c.kind === 'changed').map((c) => c.id);
      await office.ask('PUT', '/units/b4-102', { tenant: 'Typed by hand', phone: '', notes: '', rent: 1, leaseEndsOn: null });
      expect(await office.status('POST', `/imports/${next}/approve`, { changes: seen })).toBe(409);
      expect((await unit('b4-102'))?.tenant).toBe('Typed by hand');
      expect(await office.status('DELETE', `/imports/${next}`)).toBe(200);
      expect((await db.query('select content from imports where id = $1', [next])).rows).toEqual([{ content: null }]);
    });
    it('gives an office computer a key that sends files and opens nothing', async () => {
      const { secret } = (await (await office.ask('POST', '/send-keys', { name: 'Front desk' })).json()) as { secret: string };
      const post = (key: string, content: Uint8Array) => nobody.ask('POST', '/incoming?name=night.csv', content, { 'x-statewide': '1', authorization: `Bearer ${key}` });
      const roll = file('673,Pico,103,Night Tenant,2200\n');
      expect(await (await post(secret, roll)).json()).toEqual({ ok: true, new: true });
      expect(await (await post(secret, roll)).json()).toEqual({ ok: true, new: false });
      expect((await post('wrong', roll)).status).toBe(401);
      expect((await post(secret, PDF)).status).toBe(400);
      for (const url of ['/data', '/imports', '/send-keys'])
        expect((await nobody.ask('GET', url, undefined, { authorization: `Bearer ${secret}` })).status).toBe(401);
      const list = (await (await office.ask('GET', '/imports')).json()) as { id: string; sentBy: string; status: string }[];
      expect(list[0]).toMatchObject({ sentBy: 'Front desk', status: 'waiting' });
      expect((await unit('b4-103'))?.tenant).not.toBe('Night Tenant');
      const [k] = (await (await office.ask('GET', '/send-keys')).json()) as { id: string }[];
      expect(JSON.stringify(k)).not.toContain(secret);
      expect(await office.status('DELETE', `/send-keys/${k.id}`)).toBe(200);
      expect((await post(secret, file('673,Pico,103,X,1\n'))).status).toBe(401);
      await db.query("update imports set received_at = now() - interval '31 days' where status = 'waiting'");
      await office.ask('GET', '/imports');
      expect((await db.query("select 1 from imports where content is not null")).rowCount).toBe(0);
    });
    it('saves ordinary changes by itself only when that is on, and holds odd files', async () => {
      const { secret } = (await (await office.ask('POST', '/send-keys', { name: 'Nightly' })).json()) as { secret: string };
      const post = (rows: string) => nobody.ask('POST', '/incoming?name=night.csv', file(rows), { 'x-statewide': '1', authorization: `Bearer ${secret}` });
      const newest = async () => ((await (await office.ask('GET', '/imports')).json()) as { sentBy: string; status: string; held: string; saved: number; decidedBy: string }[]).find((f) => f.sentBy === 'Nightly');
      const all = (tenant: string) => ['1A', '1B', '2A', '2B'].map((u) => `9,Juniper,${u},${u === '1A' ? tenant : ''},`).join('\n');
      await office.ask('PUT', '/units/b3-1A', { tenant: 'Before', phone: '1', notes: 'Keep', rent: 5, leaseEndsOn: null });
      for (const u of ['1B', '2A', '2B']) await office.ask('PUT', `/units/b3-${u}`, { tenant: '', phone: '', notes: '', rent: null, leaseEndsOn: null });
      await post(all('Not yet'));
      expect(await newest()).toMatchObject({ status: 'waiting', held: '' });
      const [k] = (await (await office.ask('GET', '/send-keys')).json()) as { id: string; automatic: boolean }[];
      expect(k.automatic).toBe(false);
      expect(await ramon.status('PUT', `/send-keys/${k.id}`, { automatic: true })).toBe(403);
      expect(await office.status('PUT', `/send-keys/${k.id}`, { automatic: true })).toBe(200);
      await db.query("update imports set status = 'dismissed', content = null");
      await post(all('By itself'));
      expect(await newest()).toMatchObject({ status: 'approved', saved: 1, decidedBy: 'Nightly, automatically' });
      expect(await unit('b3-1A')).toMatchObject({ tenant: 'By itself', notes: 'Keep', phone: '' });
      await post('999,Unknown,1,X,1\n');
      expect(await newest()).toMatchObject({ status: 'waiting', held: 'It has a building that StateWide does not know.' });
      expect((await office.data()).data.buildings.some((b) => b.name === 'Unknown')).toBe(false);
    });
    it('notices an older report, and what was typed in after the day of a report', async () => {
      const roll = async (on: string, tenant: string) => ((await (await office.ask('POST', '/imports?name=roll.csv', new TextEncoder().encode(`Rent Roll\nAs of Date: ${on}\n${new TextDecoder().decode(file(`9,Juniper,1A,${tenant},\n`))}`))).json()) as { id: string }).id;
      const day = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-US');
      const id = await roll(day(2), 'Newest Tenant');
      const before = await open(id);
      const [c] = before.changes.filter((x) => x.kind === 'changed');
      expect(before.newerSaved).toBeNull();
      expect(c.byHand).toBeUndefined();
      expect(await office.status('POST', `/imports/${id}/approve`, { changes: [c.id] })).toBe(200);
      expect(await unit('b3-1A')).toMatchObject({ tenant: 'Newest Tenant', past: [{ name: 'By itself' }, { name: 'Before' }, { name: 'Andre Lewis' }] });
      const old = await open(await roll(day(-30), 'Old Tenant'));
      expect(old.newerSaved).toBe(before.asOf);
      expect(old.changes.find((x) => x.kind === 'changed')?.byHand).toMatch(/^2/);
    });
    it('keeps repairs on their apartment when the tenant moves out', async () => {
      const here = async () => (await office.data()).data.repairs.filter((r) => r.unitId === 'b3-1A').map((r) => r.id);
      await ramon.ask('POST', '/repairs', request('y1', { buildingId: 'b3', unitId: 'b3-1A' }));
      const kept = await here();
      const id = await add('9,Juniper,1A,VACANT,\n');
      await office.ask('POST', `/imports/${id}/approve`, { changes: (await open(id)).changes.filter((c) => c.kind === 'changed').map((c) => c.id) });
      expect((await unit('b3-1A'))?.tenant).toBe('');
      expect(await here()).toEqual(kept);
      expect((await office.repair('y1'))?.tenant).toBe('Newest Tenant');
    });
    it('is closed to managers', async () => {
      expect(await ramon.status('GET', '/imports')).toBe(403);
      expect(await ramon.status('POST', '/imports?name=x.csv', file('1,1,1,1,1'))).toBe(403);
      expect(await ramon.status('POST', '/send-keys', { name: 'x' })).toBe(403);
    });
  });
});
