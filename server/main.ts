import Anthropic from '@anthropic-ai/sdk';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { compress } from 'hono/compress';
import path from 'node:path';
import { createApp } from './app';
import { connect, migrate } from './db';
import { folderStore } from './files';
import { expireImports } from './imports';
import { createSender, sendingKey } from './sending';
import { settings } from './settings';

const s = settings();
const db = connect(s.databaseUrl);
const added = await migrate(db);
if (added.length) console.log(`Database updated: ${added.join(', ')}`);

const sender = createSender({ db, key: await sendingKey(path.dirname(s.filesFolder)), publicUrl: s.publicUrl, practice: s.practice });

const app = createApp({
  db,
  files: await folderStore(s.filesFolder),
  publicUrl: s.publicUrl,
  sender,
  helper: s.claudeKey ? { client: new Anthropic({ apiKey: s.claudeKey, maxRetries: 1 }), model: s.claudeModel } : undefined,
  // Behind a proxy every visitor would look like the proxy, so take the address it saw. Only its own, last entry can be trusted.
  addressOf: (c) => (s.behindProxy && c.req.header('x-forwarded-for')?.split(',').pop()?.trim()) || getConnInfo(c).remote.address || '',
});

const site = path.relative(process.cwd(), s.siteFolder) || '.';
// Without this the first opening takes three times as long on a weak signal. A proxy in front may not compress.
app.use('/assets/*', compress(), async (c, next) => {
  await next();
  if (c.res.ok) c.header('cache-control', 'public, max-age=31536000, immutable');
});
app.use(serveStatic({ root: site }));
app.get('/', serveStatic({ root: site, path: 'index.html' }));

const server = serve({ fetch: app.fetch, port: s.port, hostname: s.host }, () => console.log(`StateWide is running at ${s.publicUrl} (port ${s.port})`));

// Also when nobody opens the list, so tenant details never stay longer than promised.
const tidy = () => void expireImports(db).catch((e) => console.error('Could not wipe old files:', e.message));
tidy();
setInterval(tidy, 6 * 3_600_000).unref();

/** One run at a time, however long a service takes to answer. */
function every(ms: number, what: string, work: () => Promise<void>) {
  const run = () => void work().catch((e) => console.error(`${what}:`, e.message)).finally(() => setTimeout(run, ms).unref());
  setTimeout(run, 5_000).unref();
}
every(15_000, 'Could not follow up on texts', () => sender.follow());
every(20 * 60_000, 'Could not send insurance warnings', () => sender.warn());

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    server.close(() => void db.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10_000).unref();
  });
