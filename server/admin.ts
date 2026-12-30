import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { sampleData } from '../src/data/sample';
import { passwordUrl } from './app';
import { createPasswordLink } from './auth';
import { connect, migrate, transaction } from './db';
import { loadSample } from './sample';
import { settings } from './settings';

const help = `Usage:
  npm run admin -- office "Full Name" name@example.com   Adds someone to the office, or finds them, and prints a link for choosing a password
  npm run admin -- sample                                Fills an empty database with made-up buildings`;

const [command, ...args] = process.argv.slice(2);
const s = settings();
const db = connect(s.databaseUrl);
try {
  await migrate(db);
  if (command === 'office' && args.length === 2) {
    const [name, email] = [args[0].trim(), z.email().parse(args[1].trim())];
    const token = await transaction(db, null, async (tx) => {
      const found = await tx.query("select id from users where lower(email) = lower($1) and role = 'office' and active", [email]);
      const id = found.rows[0]?.id ?? randomBytes(10).toString('hex');
      if (!found.rows[0]) await tx.query("insert into users (id, name, email, role) values ($1, $2, $3, 'office')", [id, name, email]);
      return createPasswordLink(tx, id);
    });
    console.log(`Open this within 7 days to choose a password. It works once:\n${passwordUrl(s.publicUrl, token)}`);
  } else if (command === 'sample' && !args.length) {
    await loadSample(db, sampleData());
    console.log('Made-up buildings added.');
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
