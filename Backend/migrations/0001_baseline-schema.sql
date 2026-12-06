-- Up Migration

-- Baseline schema (RUN-01): the complete schema the API reads and writes, created from an
-- empty database. It replaces the DDL that initDatabase() used to run at every startup.
-- Names and NUMERIC money match today's queries. Changes from the old startup DDL:
--   * "User" is created here (it came from Prisma migrations that were never committed).
--   * Foreign keys to "User" have explicit ON DELETE actions, so the account purge job can
--     delete a user (BUG-02). "Group"."createdBy" is SET NULL: the group and its shared
--     history stay with the other members.
--   * NOT NULL, CHECK and foreign keys to "Category" encode rules the web client already
--     enforces (ARCH-02); event timestamps are TIMESTAMPTZ.
-- Still open: "Expense".date is a calendar date stored as TIMESTAMP (BUG-09), and money
-- moves to integer minor units (ADR-0004). Both change in later migrations.

CREATE TABLE "User" (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          TEXT,
  username      TEXT UNIQUE,
  income        NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (income >= 0),
  saving_target NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (saving_target >= 0),
  phone         TEXT,
  avatar_url    TEXT,
  -- Soft delete: is_active = FALSE plus deleted_at starts the 14-day grace period.
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE "UserPreferences" (
  "userId"            INTEGER PRIMARY KEY REFERENCES "User" (id) ON DELETE CASCADE,
  theme               TEXT NOT NULL DEFAULT 'system',
  currency            TEXT NOT NULL DEFAULT 'USD',
  language            TEXT NOT NULL DEFAULT 'en',
  notif_email         BOOLEAN NOT NULL DEFAULT TRUE,
  notif_budget_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  notif_weekly_report BOOLEAN NOT NULL DEFAULT TRUE,
  notif_ai_insights   BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Reference data: the ids are the keys used by the web client, the voice/receipt
-- classifier and the budget model, so they are inserted with the schema.
CREATE TABLE "Category" (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL,
  icon  TEXT,
  color TEXT
);

INSERT INTO "Category" (id, name, icon, color) VALUES
  ('food',          'Food & Dining',  'Utensils',       'hsl(var(--chart-1))'),
  ('transport',     'Transportation', 'Car',            'hsl(var(--chart-2))'),
  ('shopping',      'Shopping',       'ShoppingBag',    'hsl(var(--chart-3))'),
  ('entertainment', 'Entertainment',  'Gamepad2',       'hsl(var(--chart-4))'),
  ('utilities',     'Utilities',      'Zap',            'hsl(var(--chart-5))'),
  ('health',        'Healthcare',     'Heart',          'hsl(var(--chart-6))'),
  ('travel',        'Travel',         'Plane',          'hsl(var(--chart-8))'),
  ('other',         'Other',          'MoreHorizontal', 'hsl(var(--chart-7))');

CREATE TABLE "Budget" (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId"      INTEGER NOT NULL REFERENCES "User" (id) ON DELETE CASCADE,
  "categoryId"  TEXT NOT NULL REFERENCES "Category" (id),
  "limitAmount" NUMERIC(12, 2) NOT NULL CHECK ("limitAmount" >= 0),
  UNIQUE ("userId", "categoryId")
);

CREATE TABLE "Group" (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  description TEXT,
  "createdBy" INTEGER REFERENCES "User" (id) ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "Group_createdBy_idx" ON "Group" ("createdBy");

CREATE TABLE "GroupMember" (
  "groupId" UUID NOT NULL REFERENCES "Group" (id) ON DELETE CASCADE,
  "userId"  INTEGER NOT NULL REFERENCES "User" (id) ON DELETE CASCADE,
  PRIMARY KEY ("groupId", "userId")
);
CREATE INDEX "GroupMember_userId_idx" ON "GroupMember" ("userId");

CREATE TABLE "Expense" (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  amount       NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  "categoryId" TEXT NOT NULL REFERENCES "Category" (id),
  description  TEXT,
  date         TIMESTAMP NOT NULL,
  notes        TEXT,
  -- The payer. Purging a user removes the expenses they paid, group ones included.
  "userId"     INTEGER NOT NULL REFERENCES "User" (id) ON DELETE CASCADE,
  -- Deleting a group keeps its expenses as the payers' personal expenses.
  "groupId"    UUID REFERENCES "Group" (id) ON DELETE SET NULL
);
CREATE INDEX "Expense_userId_date_idx" ON "Expense" ("userId", date);
CREATE INDEX "Expense_groupId_idx" ON "Expense" ("groupId");

CREATE TABLE "Loan" (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId"    INTEGER NOT NULL REFERENCES "User" (id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('lent', 'borrowed')),
  amount      NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  person      TEXT NOT NULL,
  description TEXT,
  date        TIMESTAMPTZ NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled')),
  settled_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "Loan_userId_status_idx" ON "Loan" ("userId", status);

-- Down Migration

DROP TABLE "Loan";
DROP TABLE "Expense";
DROP TABLE "GroupMember";
DROP TABLE "Group";
DROP TABLE "Budget";
DROP TABLE "Category";
DROP TABLE "UserPreferences";
DROP TABLE "User";
