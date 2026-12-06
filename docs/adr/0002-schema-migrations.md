# 0002 — Schema migrations: versioned SQL files with node-pg-migrate

- **Status:** Accepted
- **Date:** 2026-12-06
- **Related:** RUN-01 (fresh database can't bootstrap), ARCH-02 (schema managed by startup DDL), BUG-02 (purge job blocked by foreign keys), P0.5

## Context
`initDatabase()` ran idempotent `CREATE`/`ALTER` statements at every API start, swallowed errors, and let the server start anyway. The `User` table was never created by it: it came from Prisma migrations that were never committed. So a fresh database could not be bootstrapped (RUN-01), and nothing recorded which schema a database had. The same DDL left `Budget."userId"` and `Group."createdBy"` without `ON DELETE` actions, which blocks the account purge (BUG-02).

What we need: versioned schema changes that are reviewed as code, applied by a separate step (local, Compose, CI, the hosting platform's release command), safe against two processes migrating at once, reversible in development, and tested against a real PostgreSQL. The API talks to PostgreSQL through raw `pg` queries in eight route files. Phase 2 adds layering and a typed query layer; this decision should not force that choice early.

## Options considered
1. **node-pg-migrate with plain `.sql` files**: PostgreSQL-only, built on the `pg` driver the API already uses. Each migration is a SQL file with `-- Up Migration` / `-- Down Migration` sections. It takes an advisory lock against concurrent runs, wraps migrations in a transaction, checks their order, and records history in `pgmigrations`. Cons: the package is ESM-only and its types don't resolve under the API's `moduleResolution: node`, so code uses the CLI rather than the programmatic `runner`. Down migrations are written by hand.
2. **Prisma Migrate**: generates SQL from `schema.prisma`. Cons: it commits the project to Prisma Client (every query rewritten) and ships an extra engine in the image. The project already lost its schema once with Prisma, when the migration files were never committed.
3. **Drizzle Kit** or **Kysely's migrator**: migrations tied to the query builder of the same name. Cons: picks the Phase 2 query layer now, and migrations become TypeScript builder code instead of SQL a reviewer can read directly.
4. **A hand-written runner** (~60 lines): no dependency. Cons: we would own locking, ordering checks and history for no gain.
5. **Keep the startup DDL**: rejected. It is the cause of RUN-01 and ARCH-02.

## Decision
- Migrations are plain SQL files in `Backend/migrations/`, named `NNNN_description.sql` (`npm run db:migrate:create -- <name>`), applied with node-pg-migrate 9: `npm run db:migrate`, rolled back with `npm run db:migrate:down`. Applied migrations are never edited; every change is a new file.
- The API no longer changes the schema at startup. Migrations run as their own step before the API starts (a one-shot Compose service in P0.6).
- Reference data the schema depends on (the eight categories, which foreign keys point to) ships inside the migration. Demo data is a separate, idempotent seed: `npm run db:seed` (`src/db/seed.ts`).
- Migrations are tested against a real PostgreSQL 17 started by Testcontainers (`src/db/*.test.ts`), through the same CLI and defaults as `npm run db:migrate`.
- The typed query layer is a separate decision (ADR-0010, Phase 2). SQL-first migrations work with any of the candidates.

## Consequences
- Fresh database → `db:migrate` → `db:seed` → the API works. Verified 2026-12-06 on an empty PostgreSQL 17: registration, demo login, and every main read endpoint, including the budget optimizer.
- Databases created by the old startup DDL are not upgraded; drop and recreate them. The owner decided on 2026-12-04 that existing data is disposable.
- The integration tests need Docker: Docker Desktop locally, the default Ubuntu runners in GitHub Actions.
- The baseline's down migration drops every table. It is for development, never for a database with data.
- Revisit the CLI-only use when the API moves to `node16`/`bundler` module resolution (Phase 2 monorepo); the programmatic `runner` could then replace the CLI in tests.
