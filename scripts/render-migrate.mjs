import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function runRenderMigrations(env = process.env, spawn = spawnSync) {
  // Never run migrations from a Render pull request preview.
  if (env.RENDER !== 'true' || env.IS_PULL_REQUEST === 'true') return 0;
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required for Render database migrations');

  // Use the CLI bin from the locked Prisma package, not its module export.
  const prisma = fileURLToPath(new URL('../node_modules/prisma/build/index.js', import.meta.url));
  const result = spawn(process.execPath, [prisma, 'migrate', 'deploy'], {
    env, stdio: 'inherit',
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

process.exitCode = runRenderMigrations();
