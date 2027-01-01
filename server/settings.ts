import path from 'node:path';

/** Everything that differs from one server to the next comes from the environment. See .env.example. */
export function settings() {
  const env = process.env;
  if (!env.DATABASE_URL) throw new Error('Set DATABASE_URL to the Postgres address. See .env.example.');
  const port = Number(env.PORT ?? 3000);
  return {
    databaseUrl: env.DATABASE_URL,
    port,
    host: env.HOST ?? '127.0.0.1',
    publicUrl: env.PUBLIC_URL ?? `http://localhost:${port}`,
    filesFolder: path.resolve(env.FILES_DIR ?? 'data/files'),
    siteFolder: path.resolve(env.SITE_DIR ?? 'dist'),
    claudeKey: env.ANTHROPIC_API_KEY ?? '',
    claudeModel: env.CLAUDE_MODEL || 'claude-opus-5-6',
    /** Offers a service that sends nothing. Only for trying things out. */
    practice: env.PRACTICE_SENDING === '1',
    behindProxy: env.BEHIND_PROXY === '1',
  };
}
