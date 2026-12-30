import { build } from 'esbuild';
import { cp, rm } from 'node:fs/promises';

// Packs the server and everything it uses into dist-server, which runs with Node alone.
await rm('dist-server', { recursive: true, force: true });
await build({
  entryPoints: ['server/main.ts', 'server/admin.ts'],
  outdir: 'dist-server',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  tsconfig: 'tsconfig.server.json',
  external: ['pg-native'],
  banner: { js: "import { createRequire as makeRequire } from 'node:module'; const require = makeRequire(import.meta.url);" },
  logLevel: 'warning',
});
await cp('server/migrations', 'dist-server/migrations', { recursive: true });
