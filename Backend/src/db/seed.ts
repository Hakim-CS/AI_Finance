/**
 * Demo data for local development and the public demo (P0.5).
 *
 *   npm run db:migrate && npm run db:seed
 *
 * Creates two demo accounts (DEMO_USERS, password DEMO_PASSWORD): 12 months of expenses plus
 * the current month to date, budgets, a shared group and loans. Idempotent: in one transaction
 * it upserts the demo users and replaces all of their data, and no one else's. Dates follow
 * the UTC calendar relative to `today`, so the demo always looks current; amounts come from a
 * fixed-seed generator per month and category, so a given month always gets the same numbers.
 */
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { Pool, type ClientBase } from 'pg';

export const DEMO_PASSWORD = 'demo1234';

export const DEMO_USERS = [
  { email: 'demo@example.com', name: 'Demo User', username: 'demo', income: 5500, savingTarget: 800 },
  { email: 'sam@example.com', name: 'Sam Rivera', username: 'sam', income: 4200, savingTarget: 500 },
] as const;

/** Fixed, so every run replaces the same group. */
const DEMO_GROUP_ID = '0d6f5a0e-3c1b-4f4e-9a57-2a9c1e6b7d10';
const MONTHS_OF_HISTORY = 12;
const BCRYPT_ROUNDS = 10; // same cost as POST /auth/register

type CategoryId = 'food' | 'transport' | 'shopping' | 'entertainment' | 'utilities' | 'health' | 'travel' | 'other';

interface CategoryProfile {
  monthlyCents: number;
  transactionsPerMonth: number;
  descriptions: readonly string[];
  /** Spending multiplier by calendar month (1-12); 0 means no spending that month. Default 1. */
  season?: Partial<Record<number, number>>;
}

// The demo user's spending: about 2,000 a month on an income of 5,500, with seasonal peaks.
const PROFILE: Record<CategoryId, CategoryProfile> = {
  food: {
    monthlyCents: 65_000, transactionsPerMonth: 10, season: { 12: 1.15 },
    descriptions: ['Groceries', 'Supermarket', 'Lunch with colleagues', 'Coffee', 'Pizza night', 'Bakery', 'Farmers market', 'Takeaway dinner'],
  },
  transport: {
    monthlyCents: 24_000, transactionsPerMonth: 5,
    descriptions: ['Monthly transit pass', 'Fuel', 'Taxi', 'Parking', 'Train ticket'],
  },
  shopping: {
    monthlyCents: 30_000, transactionsPerMonth: 3, season: { 11: 1.6, 12: 1.8 },
    descriptions: ['Clothes', 'Online order', 'Household supplies', 'Shoes'],
  },
  entertainment: {
    monthlyCents: 18_000, transactionsPerMonth: 3,
    descriptions: ['Cinema', 'Streaming subscription', 'Concert tickets', 'Board game café'],
  },
  utilities: {
    monthlyCents: 42_000, transactionsPerMonth: 3, season: { 1: 1.25, 2: 1.2, 12: 1.2 },
    descriptions: ['Electricity bill', 'Internet', 'Phone plan', 'Water bill'],
  },
  health: {
    monthlyCents: 9_000, transactionsPerMonth: 2,
    descriptions: ['Pharmacy', 'Gym membership', 'Dentist'],
  },
  travel: {
    monthlyCents: 55_000, transactionsPerMonth: 2,
    season: { 1: 0, 2: 0, 3: 0, 5: 0, 6: 0, 9: 0, 10: 0, 11: 0, 7: 1.6 },
    descriptions: ['Flight tickets', 'Hotel', 'Train to the coast'],
  },
  other: {
    monthlyCents: 12_000, transactionsPerMonth: 2,
    descriptions: ['Gift', 'Haircut', 'Donation', 'Post office'],
  },
};

const DEMO_BUDGETS: Record<CategoryId, number> = {
  food: 700, transport: 250, shopping: 350, entertainment: 200, utilities: 450, health: 120, travel: 300, other: 150,
};

interface ExpenseRow {
  amount: string;
  categoryId: CategoryId;
  description: string;
  date: string;
  userId: number;
  groupId: string | null;
}

export interface SeedSummary {
  users: number;
  expenses: number;
  budgets: number;
  loans: number;
  groups: number;
}

/** Replaces the demo accounts' data in one transaction on `client`. */
export async function seedDemo(client: ClientBase, options: { today?: Date } = {}): Promise<SeedSummary> {
  const today = options.today ?? new Date();
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, BCRYPT_ROUNDS);

  await client.query('BEGIN');
  try {
    const ids: number[] = [];
    for (const user of DEMO_USERS) {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO "User" (email, password_hash, name, username, income, saving_target)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (email) DO UPDATE SET
           password_hash = EXCLUDED.password_hash, name = EXCLUDED.name, username = EXCLUDED.username,
           income = EXCLUDED.income, saving_target = EXCLUDED.saving_target,
           phone = NULL, avatar_url = NULL, is_active = TRUE, deleted_at = NULL, updated_at = now()
         RETURNING id`,
        [user.email, passwordHash, user.name, user.username, user.income, user.savingTarget],
      );
      ids.push(rows[0].id);
    }
    const [demoId, samId] = ids;

    // Remove everything the demo users own (memberships go with the groups)
    await client.query('DELETE FROM "Group" WHERE id = $1 OR "createdBy" = ANY($2)', [DEMO_GROUP_ID, ids]);
    for (const table of ['Expense', 'Budget', 'Loan', 'UserPreferences']) {
      await client.query(`DELETE FROM "${table}" WHERE "userId" = ANY($1)`, [ids]);
    }

    await client.query(
      'INSERT INTO "UserPreferences" ("userId") SELECT unnest($1::int[])', [ids],
    );
    await client.query(
      `INSERT INTO "Budget" ("userId", "categoryId", "limitAmount")
       SELECT $1, unnest($2::text[]), unnest($3::numeric[])`,
      [demoId, Object.keys(DEMO_BUDGETS), Object.values(DEMO_BUDGETS)],
    );

    await client.query(
      `INSERT INTO "Group" (id, name, description, "createdBy") VALUES ($1, 'Shared flat', 'Bills we split', $2)`,
      [DEMO_GROUP_ID, demoId],
    );
    await client.query(
      'INSERT INTO "GroupMember" ("groupId", "userId") VALUES ($1, $2), ($1, $3)', [DEMO_GROUP_ID, demoId, samId],
    );

    const expenses = [...personalExpenses(demoId, today), ...groupExpenses(demoId, samId, today)];
    await client.query(
      `INSERT INTO "Expense" (amount, "categoryId", description, date, "userId", "groupId")
       SELECT * FROM unnest($1::numeric[], $2::text[], $3::text[], $4::timestamp[], $5::int[], $6::uuid[])`,
      [
        expenses.map((e) => e.amount), expenses.map((e) => e.categoryId), expenses.map((e) => e.description),
        expenses.map((e) => e.date), expenses.map((e) => e.userId), expenses.map((e) => e.groupId),
      ],
    );

    await client.query(
      `INSERT INTO "Loan" ("userId", type, amount, person, description, date, status, settled_at) VALUES
         ($1, 'lent', 120, 'Alex', 'Concert tickets', $2, 'open', NULL),
         ($1, 'borrowed', 300, 'Mia', 'Deposit for the flat', $3, 'settled', $4)`,
      [demoId, isoDate(addDays(today, -20)), isoDate(addDays(today, -75)), isoDate(addDays(today, -40))],
    );

    await client.query('COMMIT');
    return { users: ids.length, expenses: expenses.length, budgets: Object.keys(DEMO_BUDGETS).length, loans: 2, groups: 1 };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

/** 12 full months before today's month, plus today's month up to today (UTC calendar). */
function personalExpenses(userId: number, today: Date): ExpenseRow[] {
  const rows: ExpenseRow[] = [];
  for (const { year, month, lastDay } of recentMonths(today, MONTHS_OF_HISTORY)) {
    for (const [categoryId, profile] of Object.entries(PROFILE) as [CategoryId, CategoryProfile][]) {
      const multiplier = profile.season?.[month] ?? 1;
      if (multiplier === 0) continue;
      const random = randomFor(`${year}-${month}-${categoryId}`);
      const totalCents = Math.round(profile.monthlyCents * multiplier * (0.85 + 0.3 * random()));
      const weights = Array.from({ length: profile.transactionsPerMonth }, () => 0.5 + random());
      const weightSum = weights.reduce((sum, w) => sum + w, 0);
      let remaining = totalCents;
      weights.forEach((weight, i) => {
        const cents = i === weights.length - 1 ? remaining : Math.floor((totalCents * weight) / weightSum);
        remaining -= cents;
        const day = 1 + Math.floor(random() * 28);
        const description = profile.descriptions[Math.floor(random() * profile.descriptions.length)];
        if (day <= lastDay) {
          rows.push({ amount: formatCents(cents), categoryId, description, date: isoDate(new Date(Date.UTC(year, month - 1, day))), userId, groupId: null });
        }
      });
    }
  }
  return rows;
}

/** The last three months of the shared flat's bills, paid by either member. */
function groupExpenses(demoId: number, samId: number, today: Date): ExpenseRow[] {
  const bills = [
    { day: 3, categoryId: 'utilities', description: 'Internet (shared)', baseCents: 4_500, paidBy: demoId },
    { day: 12, categoryId: 'food', description: 'Shared groceries', baseCents: 9_500, paidBy: samId },
    { day: 20, categoryId: 'other', description: 'Cleaning supplies', baseCents: 2_500, paidBy: samId },
  ] as const;
  const rows: ExpenseRow[] = [];
  for (const { year, month, lastDay } of recentMonths(today, 2)) {
    const random = randomFor(`${year}-${month}-group`);
    for (const bill of bills) {
      const cents = Math.round(bill.baseCents * (0.9 + 0.2 * random()));
      if (bill.day <= lastDay) {
        rows.push({
          amount: formatCents(cents), categoryId: bill.categoryId, description: bill.description,
          date: isoDate(new Date(Date.UTC(year, month - 1, bill.day))), userId: bill.paidBy, groupId: DEMO_GROUP_ID,
        });
      }
    }
  }
  return rows;
}

/** The `count` months before today's month and today's month itself; lastDay caps the current one at today. */
function recentMonths(today: Date, count: number): { year: number; month: number; lastDay: number }[] {
  const months = [];
  for (let back = count; back >= 0; back--) {
    const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - back, 1));
    const daysInMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
    months.push({
      year: start.getUTCFullYear(),
      month: start.getUTCMonth() + 1,
      lastDay: back === 0 ? today.getUTCDate() : daysInMonth,
    });
  }
  return months;
}

/** A deterministic random generator (mulberry32) seeded from a label (FNV-1a hash). */
function randomFor(label: string): () => number {
  let seed = 0x811c9dc5;
  for (let i = 0; i < label.length; i++) seed = Math.imul(seed ^ label.charCodeAt(i), 0x01000193) >>> 0;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatCents(cents: number): string {
  return `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

async function main(): Promise<void> {
  dotenv.config({ quiet: true });
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL not set');

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    const summary = await seedDemo(client);
    console.log(`[Seed] Demo data ready: ${JSON.stringify(summary)}`);
    console.log(`[Seed] Log in as ${DEMO_USERS[0].email} / ${DEMO_PASSWORD}`);
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error('[Seed] Failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
