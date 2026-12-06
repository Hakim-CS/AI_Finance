import bcrypt from 'bcryptjs';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONTAINER_TIMEOUT_MS, startMigratedPostgres } from '../test/postgres';
import { DEMO_PASSWORD, DEMO_USERS, seedDemo } from './seed';

// Integration test: needs Docker.
const TODAY = new Date(Date.UTC(2026, 11, 6)); // 6 December 2026
const DEMO_EMAILS = DEMO_USERS.map((u) => u.email);

let container: StartedPostgreSqlContainer;
let db: Client;

beforeAll(async () => {
  container = await startMigratedPostgres();
  db = new Client({ connectionString: container.getConnectionUri() });
  await db.connect();
}, CONTAINER_TIMEOUT_MS);

afterAll(async () => {
  await db?.end();
  await container?.stop();
});

async function demoUserIds(): Promise<number[]> {
  const { rows } = await db.query<{ id: number }>(
    'SELECT id FROM "User" WHERE email = ANY($1) ORDER BY email', [DEMO_EMAILS],
  );
  return rows.map((r) => r.id);
}

/** Everything the seed owns, without generated ids or timestamps. */
async function demoData() {
  const ids = await demoUserIds();
  const rows = async (sql: string) => (await db.query(sql, [ids])).rows;
  return {
    users: await rows(`SELECT id, email, name, username, income, saving_target, is_active, deleted_at
                       FROM "User" WHERE id = ANY($1) ORDER BY id`),
    expenses: await rows(`SELECT "userId", "categoryId", amount, description, date, "groupId" FROM "Expense"
                          WHERE "userId" = ANY($1) ORDER BY "userId", date, "categoryId", amount, description`),
    budgets: await rows(`SELECT "userId", "categoryId", "limitAmount" FROM "Budget"
                         WHERE "userId" = ANY($1) ORDER BY "userId", "categoryId"`),
    loans: await rows(`SELECT "userId", type, amount, person, status, date FROM "Loan"
                       WHERE "userId" = ANY($1) ORDER BY "userId", date`),
    groups: await rows(`SELECT g.id, g.name, g."createdBy", array_agg(m."userId" ORDER BY m."userId") AS members
                        FROM "Group" g JOIN "GroupMember" m ON m."groupId" = g.id
                        WHERE g."createdBy" = ANY($1) GROUP BY g.id ORDER BY g.id`),
    preferences: await rows(`SELECT "userId", theme, currency, language FROM "UserPreferences"
                             WHERE "userId" = ANY($1) ORDER BY "userId"`),
  };
}

describe('seedDemo', () => {
  it('creates the demo accounts with a year of expenses, budgets and a previous month to optimize from', async () => {
    await seedDemo(db, { today: TODAY });

    const { rows: [demo] } = await db.query<{ id: number; password_hash: string; income: string }>(
      'SELECT id, password_hash, income FROM "User" WHERE email = $1', [DEMO_USERS[0].email],
    );
    expect(demo).toBeDefined();
    expect(await bcrypt.compare(DEMO_PASSWORD, demo.password_hash)).toBe(true);
    expect(Number(demo.income)).toBeGreaterThan(0);

    // 12 full months before December 2026, plus December up to today
    const { rows: months } = await db.query<{ month: string }>(
      `SELECT DISTINCT to_char(date, 'YYYY-MM') AS month FROM "Expense"
       WHERE "userId" = $1 AND "groupId" IS NULL ORDER BY month`, [demo.id],
    );
    expect(months.map((m) => m.month)).toEqual([
      '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
      '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
    ]);

    const { rows: [span] } = await db.query<{ last: Date; categories: string }>(
      `SELECT max(date) AS last, count(DISTINCT "categoryId") AS categories FROM "Expense" WHERE "userId" = $1`,
      [demo.id],
    );
    expect(span.last.getTime()).toBeLessThanOrEqual(new Date(2026, 11, 6).getTime()); // no future expenses
    expect(Number(span.categories)).toBe(8);

    const { rows: [previous] } = await db.query<{ total: string }>(
      `SELECT sum(amount) AS total FROM "Expense"
       WHERE "userId" = $1 AND date >= '2026-11-01' AND date < '2026-12-01'`, [demo.id],
    );
    expect(Number(previous.total)).toBeGreaterThan(0);

    const { rows: budgets } = await db.query('SELECT 1 FROM "Budget" WHERE "userId" = $1', [demo.id]);
    expect(budgets).toHaveLength(8);
  });

  it('is idempotent: running it again leaves the same data', async () => {
    await seedDemo(db, { today: TODAY });
    const first = await demoData();

    await seedDemo(db, { today: TODAY });

    expect(await demoData()).toEqual(first);
  });

  it("leaves other users' data untouched", async () => {
    const { rows: [other] } = await db.query<{ id: number }>(
      `INSERT INTO "User" (email, password_hash) VALUES ('someone@example.com', 'x') RETURNING id`,
    );
    await db.query(
      `INSERT INTO "Expense" (amount, "categoryId", date, "userId") VALUES (9.99, 'food', '2026-12-01', $1)`,
      [other.id],
    );

    await seedDemo(db, { today: TODAY });

    const { rows } = await db.query('SELECT amount FROM "Expense" WHERE "userId" = $1', [other.id]);
    expect(rows).toEqual([{ amount: '9.99' }]);
  });
});
