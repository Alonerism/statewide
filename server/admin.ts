import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { sampleData } from '../src/data/sample';
import { passwordUrl } from './app';
import { createPasswordLink } from './auth';
import { connect, migrate, transaction } from './db';
import { loadSample } from './sample';
import { settings } from './settings';

const help = `Usage:
  npm run admin -- office "Full Name" name@example.com   Adds someone to the office, or finds them, and prints a link for choosing a password
  npm run admin -- owner "Full Name" name@example.com    The same, and makes them the one person who can switch between everyone's views
  npm run admin -- sample                                Fills an empty database with made-up buildings
  npm run admin -- backup <folder>                       Saves the database and all files there, and keeps the last 30 days of databases`;

const KEEP = 30;

/** Needs Postgres's own pg_dump. The database goes first, so every file it knows about is copied after it. */
async function backup(folder: string) {
  await mkdir(folder, { recursive: true });
  const name = `statewide-${new Date().toISOString().slice(0, 10)}.dump`;
  const file = path.join(folder, name);
  await new Promise<void>((ok, fail) =>
    // The address goes in the environment, because other people on the computer can read a command's arguments.
    spawn('pg_dump', ['--format=custom', `--file=${file}.part`], { stdio: 'inherit', env: { ...process.env, ...pgEnv(s.databaseUrl) } })
      .on('error', () => fail(new Error('pg_dump did not start. It comes with Postgres and has to be on the PATH.')))
      .on('exit', (code) => (code === 0 ? ok() : fail(new Error('pg_dump failed, so there is no new backup.')))),
  );
  // Reads it back in full, so a damaged backup is found now and not on the day it is needed.
  await new Promise<void>((ok, fail) =>
    spawn('pg_restore', ['--file=-', `${file}.part`], { stdio: ['ignore', 'ignore', 'inherit'] })
      .on('error', () => fail(new Error('pg_restore did not start. It comes with Postgres and has to be on the PATH.')))
      .on('exit', (code) => (code === 0 ? ok() : fail(new Error('The new backup can not be read back, so it was not kept.')))),
  );
  await rename(`${file}.part`, file);
  await mkdir(s.filesFolder, { recursive: true });
  await copyNew(s.filesFolder, path.join(folder, 'files'));
  const dumps = (await readdir(folder)).filter((f) => /^statewide-\d{4}-\d\d-\d\d\.dump$/.test(f)).sort();
  for (const old of dumps.slice(0, -KEEP)) await rm(path.join(folder, old));
  return file;
}

/** A stored file never changes, so only new ones are copied. One that was cut off by a full disk or a restart is copied again. */
async function copyNew(from: string, to: string) {
  const size = (f: string) => stat(f).then((x) => x.size, () => -1);
  for (const e of await readdir(from, { recursive: true, withFileTypes: true })) {
    if (!e.isFile() || e.name.endsWith('.part')) continue;
    const source = path.join(e.parentPath, e.name);
    const copy = path.join(to, path.relative(from, source));
    if ((await size(copy)) === (await size(source))) continue;
    await mkdir(path.dirname(copy), { recursive: true });
    await copyFile(source, `${copy}.part`);
    await rename(`${copy}.part`, copy);
  }
}

function pgEnv(address: string) {
  const u = new URL(address);
  const env: Record<string, string> = { PGHOST: u.searchParams.get('host') ?? u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: decodeURIComponent(u.pathname.slice(1)) };
  const ssl = u.searchParams.get('sslmode');
  if (ssl) env.PGSSLMODE = ssl;
  return env;
}

const [command, ...args] = process.argv.slice(2);
const s = settings();
const db = connect(s.databaseUrl);
try {
  await migrate(db);
  if ((command === 'office' || command === 'owner') && args.length === 2) {
    const [name, email] = [args[0].trim(), z.email().parse(args[1].trim())];
    const token = await transaction(db, null, async (tx) => {
      const found = await tx.query("select id from users where lower(email) = lower($1) and role = 'office' and active", [email]);
      const id = found.rows[0]?.id ?? randomBytes(10).toString('hex');
      if (!found.rows[0]) await tx.query("insert into users (id, name, email, role) values ($1, $2, $3, 'office')", [id, name, email]);
      if (command === 'owner') {
        await tx.query('update users set owner = false where owner and id <> $1', [id]);
        await tx.query('update users set owner = true where id = $1', [id]);
      }
      return createPasswordLink(tx, id);
    });
    console.log(`Open this within 7 days to choose a password. It works once:\n${passwordUrl(s.publicUrl, token)}`);
  } else if (command === 'sample' && !args.length) {
    await loadSample(db, sampleData());
    console.log('Made-up buildings added.');
  } else if (command === 'backup' && args.length === 1) {
    console.log(`Saved ${await backup(path.resolve(args[0]))}`);
  } else {
    console.log(help);
    process.exitCode = 1;
  }
} catch (e) {
  console.error((e as { code?: string }).code === '23505' ? 'Someone with that email already exists, as a manager or without access.' : e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await db.end();
}
