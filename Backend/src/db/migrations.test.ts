import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONTAINER_TIMEOUT_MS, MIGRATION_COUNT, migrate, startMigratedPostgres } from '../test/postgres';

// Integration test: needs Docker. Applies the real migrations to a throwaway PostgreSQL.
const TABLES = ['Budget', 'Category', 'Expense', 'Group', 'GroupMember', 'Loan', 'User', 'UserPreferences'];

let container: StartedPostgreSqlContainer;
let db: Client;

async function publicTables(): Promise<string[]> {
  const { rows } = await db.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name <> 'pgmigrations' ORDER BY table_name`,
  );
  return rows.map((r) => r.table_name);
}

async function insertUser(email: string): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO "User" (email, password_hash) VALUES ($1, 'x') RETURNING id`,
    [email],
  );
  return rows[0].id;
}

beforeAll(async () => {
  container = await startMigratedPostgres();
  db = new Client({ connectionString: container.getConnectionUri() });
  await db.connect();
}, CONTAINER_TIMEOUT_MS);

afterAll(async () => {
  await db?.end();
  await container?.stop();
});

describe('baseline migration', () => {
  it('creates every table and the reference categories on an empty database', async () => {
    expect(await publicTables()).toEqual(TABLES);

    const { rows } = await db.query<{ id: string }>('SELECT id FROM "Category" ORDER BY id');
    expect(rows.map((r) => r.id)).toEqual(
      ['entertainment', 'food', 'health', 'other', 'shopping', 'transport', 'travel', 'utilities'],
    );
  });

  it('lets the purge job delete a user who has budgets, a group, expenses, a loan and preferences (BUG-02)', async () => {
    await db.query('BEGIN');
    try {
      const leaving = await insertUser('leaving@example.com');
      const staying = await insertUser('staying@example.com');

      const { rows: [group] } = await db.query<{ id: string }>(
        `INSERT INTO "Group" (name, "createdBy") VALUES ('Flat', $1) RETURNING id`, [leaving],
      );
      await db.query(`INSERT INTO "GroupMember" ("groupId", "userId") VALUES ($1, $2), ($1, $3)`, [group.id, leaving, staying]);
      await db.query(`INSERT INTO "Budget" ("userId", "categoryId", "limitAmount") VALUES ($1, 'food', 400)`, [leaving]);
      await db.query(`INSERT INTO "Loan" ("userId", type, amount, person, date) VALUES ($1, 'lent', 50, 'Sam', now())`, [leaving]);
      await db.query(`INSERT INTO "UserPreferences" ("userId") VALUES ($1)`, [leaving]);
      await db.query(
        `INSERT INTO "Expense" (amount, "categoryId", date, "userId", "groupId") VALUES
           (12.50, 'food', now(), $1, NULL), (30, 'utilities', now(), $2, $3)`,
        [leaving, staying, group.id],
      );

      // The statement the hourly purge job runs (account.routes.ts)
      await db.query('DELETE FROM "User" WHERE id = $1', [leaving]);

      for (const table of ['Budget', 'Loan', 'UserPreferences', 'GroupMember', 'Expense']) {
        const { rows } = await db.query(`SELECT 1 FROM "${table}" WHERE "userId" = $1`, [leaving]);
        expect(rows, `${table} rows of the purged user`).toHaveLength(0);
      }
      // The group and the other member's share of it stay
      const { rows: groups } = await db.query(`SELECT "createdBy" FROM "Group" WHERE id = $1`, [group.id]);
      expect(groups).toEqual([{ createdBy: null }]);
      const { rows: remaining } = await db.query(
        `SELECT 1 FROM "Expense" WHERE "groupId" = $1 AND "userId" = $2`, [group.id, staying],
      );
      expect(remaining).toHaveLength(1);
    } finally {
      await db.query('ROLLBACK');
    }
  });

  it('rolls back to an empty schema and migrates up again', async () => {
    await migrate(container.getConnectionUri(), 'down', MIGRATION_COUNT);
    expect(await publicTables()).toEqual([]);

    await migrate(container.getConnectionUri(), 'up');
    expect(await publicTables()).toEqual(TABLES);
  });
});
