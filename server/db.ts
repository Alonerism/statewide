import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

// Calendar dates stay 'YYYY-MM-DD' text and amounts become numbers, as in src/data/types.ts.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1182 as never, (v: string) => (v === '{}' ? [] : v.slice(1, -1).split(',')));
pg.types.setTypeParser(1700, Number);

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function connect(url: string): Db {
  const db = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 10_000 });
  // A dropped idle connection is replaced on the next query. Without this it would end the process.
  db.on('error', (e) => console.error('Database connection lost:', e.message));
  return db;
}

/** Runs all of the work or none of it. The user id ends up in the change history. */
export async function transaction<T>(db: Db, userId: string | null, work: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await db.connect();
  let broken = false;
  try {
    await tx.query('begin');
    await tx.query("select set_config('statewide.user_id', $1, true)", [userId ?? '']);
    const result = await work(tx);
    await tx.query('commit');
    return result;
  } catch (e) {
    await tx.query('rollback').catch(() => {
      broken = true;
    });
    throw e;
  } finally {
    tx.release(broken);
  }
}

/** Applies the files in server/migrations that this database has not had yet, in order. */
export async function migrate(db: Db): Promise<string[]> {
  const folder = new URL('./migrations/', import.meta.url);
  const files = (await readdir(folder)).filter((f) => f.endsWith('.sql')).sort();
  return transaction(db, null, async (tx) => {
    await tx.query('select pg_advisory_xact_lock(7823001)');
    await tx.query('create table if not exists migrations (name text primary key, applied_at timestamptz not null default now())');
    const { rows } = await tx.query('select name from migrations');
    const fresh = files.filter((f) => !rows.some((r) => r.name === f));
    for (const name of fresh) {
      await tx.query(await readFile(new URL(name, folder), 'utf8'));
      await tx.query('insert into migrations (name) values ($1)', [name]);
    }
    return fresh;
  });
}
