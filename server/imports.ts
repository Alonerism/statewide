import type { Context, Hono } from 'hono';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { ImportColumns, ImportFile, ImportReview, SendKey } from '../src/data/types';
import { body, key, stop, type Env } from './app';
import { transaction, type Db, type Tx } from './db';
import { rememberTenant } from './keep';
import { asOf, compare, doubts, guess, hasTitleRows, headingsOf, readTable, readUnits, TOP, UnreadableFile, type KnownBuilding } from './yardi';

const KEEP_DAYS = 30;
const MAX_WAITING = 50;

const newId = () => randomBytes(10).toString('hex');
const fingerprint = (content: string | Uint8Array) => createHash('sha256').update(content).digest();

const FILE = `id, name, received_at as "receivedAt", sent_by as "sentBy", status, decided_by as "decidedBy", saved, held`;
const column = z.number().int().min(0).max(500).optional();
const columnsBody = z.object({
  headingRow: z.number().int().min(0).max(TOP - 1),
  columns: z.object({ property: column, building: column, address: column, unit: column, tenant: column, phone: column, rent: column, leaseEndsOn: column }),
  property: z.string().trim().max(30),
});

/** Wipes files that nobody decided on. Their names stay in the list. */
export const expireImports = (db: Db) =>
  db.query(`update imports set content = null, status = 'expired' where status = 'waiting' and received_at < now() - make_interval(days => $1)`, [KEEP_DAYS]);

async function receive(db: Db, content: Uint8Array, name: string, sentBy: string): Promise<{ id: string; isNew: boolean }> {
  try {
    await readTable(content);
  } catch (e) {
    if (e instanceof UnreadableFile) throw stop(400, e.message);
    throw e;
  }
  await expireImports(db);
  return transaction(db, null, async (tx) => {
    await tx.query('select pg_advisory_xact_lock(7823002)');
    const print = fingerprint(content);
    const { rows } = await tx.query(`select id, status, fingerprint = $1 as same from imports where status = 'waiting' or received_at = (select max(received_at) from imports) order by received_at desc`, [print]);
    // Already waiting, or the very last file again. An older one can come back, because the data may have moved on since.
    const again = rows.find((r) => r.same && (r.status === 'waiting' || r.status === 'approved'));
    if (again) return { id: again.id, isNew: false };
    if (rows.filter((r) => r.status === 'waiting').length >= MAX_WAITING) throw stop(429, 'Too many files are waiting. The office has to look at those first.');
    const id = newId();
    await tx.query('insert into imports (id, name, sent_by, fingerprint, content) values ($1, $2, $3, $4, $5)', [id, name, sentBy, print, Buffer.from(content)]);
    return { id, isNew: true };
  });
}

function fileName(c: Context): string {
  // eslint-disable-next-line no-control-regex
  return (c.req.query('name') ?? '').replace(/[\x00-\x1f]/g, '').trim().slice(0, 200) || 'File without a name';
}

const sent = async (c: Context) => new Uint8Array(await c.req.arrayBuffer());

/** For the program on an office computer. It has a key and no sign-in, and learns nothing from the answer. */
export function addIncoming(api: Hono<Env>, db: Db) {
  api.post('/incoming', async (c) => {
    const secret = c.req.header('authorization')?.match(/^Bearer (\S{1,100})$/)?.[1] ?? '';
    const { rows } = await db.query('update send_keys set last_used = now() where token_hash = $1 and revoked_at is null returning name, automatic', [fingerprint(secret)]);
    if (!rows[0]) throw stop(401, 'This key does not work.');
    const { id, isNew } = await receive(db, await sent(c), fileName(c), rows[0].name);
    if (isNew && rows[0].automatic) await saveByItself(db, id, rows[0].name);
    return c.json({ ok: true, new: isNew });
  });
}

async function knownBuildings(q: Pick<Db, 'query'>): Promise<KnownBuilding[]> {
  const buildings = (await q.query('select id, code, yardi_code, name, address from buildings order by id')).rows;
  const units = (await q.query('select id, building_id, label, yardi_code, tenant, phone, rent, lease_ends_on from units where removed_at is null order by label, id')).rows;
  return buildings.map((b) => ({ ...b, units: units.filter((u) => u.building_id === b.id) }));
}

interface Row extends ImportFile { content: Uint8Array | null; property: string }

/** Everything the office needs to decide. Worked out afresh each time, so it always compares with the data of this moment. */
async function look(q: Pick<Db, 'query'>, id: string) {
  const { rows } = await q.query(`select ${FILE}, content, property from imports where id = $1`, [id]);
  if (!rows[0]) throw stop(404, 'That file is no longer there.');
  const { content, property, ...file } = rows[0] as Row;
  if (!content) throw stop(409, 'This file was already dealt with.');
  const table = await readTable(new Uint8Array(content));
  const top = table.slice(0, TOP);
  const layouts = (await q.query('select headings, columns from import_layouts where headings = any($1)', [top.map(headingsOf)])).rows;
  const at = top.findIndex((r) => layouts.some((l) => l.headings.equals(headingsOf(r))));
  const plan = at >= 0
    ? { headingRow: at, columns: layouts.find((l) => l.headings.equals(headingsOf(top[at]))).columns as ImportColumns }
    : guess(table);
  const titled = hasTitleRows(table, plan.headingRow, plan.columns);
  const confirmed = at >= 0 && (plan.columns.property !== undefined || property !== '' || titled);
  const { buildings, warnings } = confirmed ? readUnits(table, plan.headingRow, plan.columns, property) : { buildings: [], warnings: [] };
  const result = compare(buildings, confirmed ? await knownBuildings(q) : []);
  const day = asOf(table, plan.headingRow);
  // Only a file with apartments counts. A property list says nothing about who lives where.
  const newest = (await q.query("select max(as_of) as on from imports where status = 'approved'")).rows[0].on as string | null;
  const hand = confirmed && day ? await changedByHand(q, day) : new Map<string, string>();
  const changes = result.changes.map(({ shown, step }) => {
    const on = step?.do === 'change' ? hand.get(step.unitId) : undefined;
    return on ? { ...shown, byHand: on } : shown;
  });
  const review: ImportReview = { file, rows: top, ...plan, property, titled, confirmed, changes, same: result.same, warnings, asOf: day, newerSaved: day && plan.columns.unit !== undefined && newest && newest > day ? newest : null };
  return { review, result, table };
}

/** Apartments whose tenant or rent someone typed in after the day of the file, with the day they did. The file can't know about that. */
async function changedByHand(q: Pick<Db, 'query'>, since: string): Promise<Map<string, string>> {
  const { rows } = await q.query(
    `select record_id as id, max(at)::date as on from changes c
     where record = 'units' and action = 'update' and user_id is not null and at::date > $1
       and (before -> 'tenant', before -> 'phone', before -> 'rent', before -> 'lease_ends_on') is distinct from (after -> 'tenant', after -> 'phone', after -> 'rent', after -> 'lease_ends_on')
       and user_id not like 'import %' and not exists (select from imports i where i.decided_at = c.at)
     group by record_id`, [since]);
  return new Map(rows.map((r) => [r.id, r.on]));
}

async function save(tx: Tx, result: ReturnType<typeof compare>, accept: Set<string>, on: string | null): Promise<number> {
  for (const l of result.links) await tx.query(`update ${l.table} set yardi_code = $2 where id = $1`, [l.id, l.code]);
  const addUnit = (buildingId: string, u: { code: string; tenant?: string; phone?: string; rent?: number; leaseEndsOn?: string }) =>
    // An apartment that was taken off the building earlier comes back with its history.
    tx.query(
      `insert into units (id, building_id, label, yardi_code, tenant, phone, rent, lease_ends_on) values ($1, $2, $3, $3, $4, $5, $6, $7)
       on conflict (building_id, label) do update set removed_at = null, yardi_code = $3, tenant = $4, phone = $5, rent = $6, lease_ends_on = $7`,
      [newId(), buildingId, u.code, u.tenant ?? '', u.phone ?? '', u.rent ?? null, u.leaseEndsOn ?? null]);
  let saved = 0;
  for (const { shown, step } of result.changes) {
    if (!step || !accept.has(shown.id)) continue;
    saved++;
    if (step.do === 'unit') await addUnit(step.buildingId, step.unit);
    else if (step.do === 'building') {
      const id = newId();
      await tx.query('insert into buildings (id, code, yardi_code, name, address, color) values ($1, $2, $2, $3, $4, (select count(*) from buildings))',
        [id, step.building.code, step.building.name, step.building.address]);
      for (const u of step.building.units) await addUnit(id, u);
    } else {
      if (step.to.tenant !== undefined) {
        const { rows } = await tx.query('select id, tenant, phone from units where id = $1', [step.unitId]);
        await rememberTenant(tx, rows[0], step.to.tenant, on);
      }
      const names = Object.keys(step.to) as (keyof typeof step.to)[];
      await tx.query(`update units set ${names.map((n, i) => `${n} = $${i + 2}`).join(', ')} where id = $1`, [step.unitId, ...names.map((n) => step.to[n])]);
    }
  }
  return saved;
}

/** The day to remember for a rent roll. A property list has none, because it says nothing about who lives where. */
const about = (review: ImportReview) => (review.columns.unit === undefined ? null : review.asOf);

/** Saves the whole file or nothing of it. Whatever goes wrong, the file is still there for the office. */
async function saveByItself(db: Db, id: string, sender: string) {
  let held: string;
  try {
    held = await transaction(db, `import ${id}`, async (tx) => {
      await tx.query('lock table buildings, units in share row exclusive mode');
      const { result, review } = await look(tx, id);
      const doubt = review.newerSaved ? 'A newer report was already saved.' : review.changes.some((x) => x.byHand) ? 'Someone changed some of these apartments by hand after the day of this report.' : review.confirmed ? doubts(result, review.warnings.length) : 'Someone has to check the columns of this kind of report once.';
      if (doubt) return doubt;
      const count = await save(tx, result, new Set(result.changes.map((x) => x.shown.id)), review.asOf);
      await tx.query(`update imports set status = 'approved', content = null, decided_by = $2, decided_at = now(), saved = $3, as_of = $4 where id = $1`, [id, `${sender}, automatically`, count, about(review)]);
      return '';
    });
  } catch (e) {
    console.error(`Import ${id}`, e);
    held = 'Something went wrong while saving it by itself.';
  }
  if (held) await db.query('update imports set held = $2 where id = $1', [id, held]);
}

/** Office only: the caller adds these after its check. */
export function addImports(api: Hono<Env>, db: Db) {
  api.get('/imports', async (c) => {
    await expireImports(db);
    return c.json((await db.query(`select ${FILE} from imports order by (status = 'waiting') desc, received_at desc limit 50`)).rows);
  });

  api.post('/imports', async (c) => c.json({ id: (await receive(db, await sent(c), fileName(c), c.get('me').name)).id }));

  api.get('/imports/:id', async (c) => c.json((await look(db, key(c))).review));

  api.put('/imports/:id/columns', async (c) => {
    const id = key(c);
    const plan = await body(c, columnsBody);
    if (plan.columns.unit === undefined && plan.columns.property === undefined) throw stop(400, 'Pick the column with the apartments, or the one with the property codes.');
    const { table } = await look(db, id);
    if (plan.columns.property === undefined && !plan.property && !hasTitleRows(table, plan.headingRow, plan.columns))
      throw stop(400, 'Pick the column with the property code, or type the code for this file.');
    if (!table[plan.headingRow]) throw stop(400, 'Pick the row with the headings.');
    await transaction(db, c.get('me').id, async (tx) => {
      await tx.query('update imports set property = $2 where id = $1', [id, plan.columns.property === undefined ? plan.property : '']);
      // An earlier choice of another row in this same file would otherwise be found first.
      await tx.query('delete from import_layouts where headings = any($1)', [table.slice(0, TOP).map(headingsOf)]);
      await tx.query('insert into import_layouts (headings, columns) values ($1, $2)', [headingsOf(table[plan.headingRow]), JSON.stringify(plan.columns)]);
    });
    return c.json((await look(db, id)).review);
  });

  api.post('/imports/:id/approve', async (c) => {
    const id = key(c);
    const { changes } = await body(c, z.object({ changes: z.array(z.string().max(40)).max(50_000) }));
    const saved = await transaction(db, c.get('me').id, async (tx) => {
      await tx.query('select 1 from imports where id = $1 for update', [id]);
      // Nobody else can change an apartment between the comparison and the save.
      await tx.query('lock table buildings, units in share row exclusive mode');
      const { result, review } = await look(tx, id);
      if (!review.confirmed) throw stop(400, 'Check the columns first.');
      const now = new Set(result.changes.filter((x) => x.step).map((x) => x.shown.id));
      if (changes.some((x) => !now.has(x))) throw stop(409, 'Something changed in StateWide since you opened this. Look at the list again.');
      const count = await save(tx, result, new Set(changes), review.asOf);
      await tx.query(`update imports set status = 'approved', content = null, decided_by = $2, decided_at = now(), saved = $3, as_of = $4 where id = $1`, [id, c.get('me').name, count, about(review)]);
      return count;
    });
    return c.json({ saved });
  });

  api.delete('/imports/:id', async (c) => {
    await db.query(`update imports set status = 'dismissed', content = null, decided_by = $2, decided_at = now() where id = $1 and status = 'waiting'`, [key(c), c.get('me').name]);
    return c.json({ ok: true });
  });

  api.get('/send-keys', async (c) => {
    const { rows } = await db.query(`select id, name, created_at as "createdAt", last_used as "lastUsed", automatic, revoked_at is null as active from send_keys order by revoked_at is null desc, created_at desc`);
    return c.json(rows as SendKey[]);
  });

  api.post('/send-keys', async (c) => {
    const { name } = await body(c, z.object({ name: z.string().trim().min(1).max(100) }));
    const secret = randomBytes(32).toString('hex');
    await db.query('insert into send_keys (id, name, token_hash, created_by) values ($1, $2, $3, $4)', [newId(), name, fingerprint(secret), c.get('me').name]);
    return c.json({ secret });
  });

  api.put('/send-keys/:id', async (c) => {
    const { automatic } = await body(c, z.object({ automatic: z.boolean() }));
    await db.query('update send_keys set automatic = $2 where id = $1', [key(c), automatic]);
    return c.json({ ok: true });
  });

  api.delete('/send-keys/:id', async (c) => {
    await db.query('update send_keys set revoked_at = now() where id = $1 and revoked_at is null', [key(c)]);
    return c.json({ ok: true });
  });
}
