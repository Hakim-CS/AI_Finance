import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

// Test helper (excluded from the build): a throwaway PostgreSQL in Docker, migrated with the
// same CLI and defaults that `npm run db:migrate` uses.

const API_DIR = path.resolve(__dirname, '..', '..');
const MIGRATE_CLI = path.join(API_DIR, 'node_modules', 'node-pg-migrate', 'bin', 'node-pg-migrate.js');

export const POSTGRES_IMAGE = 'postgres:17-alpine';
export const MIGRATION_COUNT = fs
  .readdirSync(path.join(API_DIR, 'migrations'))
  .filter((file) => file.endsWith('.sql')).length;

/** Starting a container can take a while on the first image pull. */
export const CONTAINER_TIMEOUT_MS = 120_000;

export async function migrate(databaseUrl: string, direction: 'up' | 'down', count?: number): Promise<void> {
  const args = [MIGRATE_CLI, direction, ...(count === undefined ? [] : [String(count)]), '--no-verbose'];
  await promisify(execFile)(process.execPath, args, {
    cwd: API_DIR,
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
}

export async function startMigratedPostgres(): Promise<StartedPostgreSqlContainer> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  await migrate(container.getConnectionUri(), 'up');
  return container;
}
