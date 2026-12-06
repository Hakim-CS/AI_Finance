# Architecture Decision Records

Significant technical decisions are recorded as short ADRs: **context → decision → consequences**.
They show reviewers *why* the system looks the way it does, which matters as much as what it does.

- File name: `NNNN-kebab-case-title.md` (e.g. `0002-data-access-and-migrations.md`)
- Status flow: `Proposed` → `Accepted` → (`Superseded by NNNN` | `Deprecated`)
- Accepted ADRs are never edited in substance. Write a new ADR that supersedes the old one.
- After accepting one, add it to the **Decisions** table in `PROGRESS.md`.
- Numbers 0001–0007 are reserved for the queue below; any other decision takes the next free number.

## Written

| ADR | Title | Status | Date |
|---|---|---|---|
| [0002](0002-schema-migrations.md) | Schema migrations: versioned SQL files with node-pg-migrate | Accepted | 2026-12-06 |
| [0008](0008-test-runner-vitest.md) | Test runner: Vitest | Accepted | 2026-12-04 |
| [0009](0009-python-environment-uv.md) | Python environment: a uv project with a lockfile | Accepted | 2026-12-06 |

## Queue
Write these when the decision is made. The recommendations come from the 2026-12-04 audit (`docs/AUDIT.md`).

| ADR | Question | Recommendation to evaluate | Driven by |
|---|---|---|---|
| 0001 | Monorepo tooling | npm workspaces: no new tool, matches the existing npm lockfiles | Phase 2 |
| 0003 | ML integration boundary | A persistent Python HTTP service (FastAPI) instead of per-request child processes | SEC-01, ARCH-04 |
| 0004 | Money representation | Integer minor units (`BIGINT`) plus an ISO-4217 currency per account/transaction | BUG-03, BUG-06 |
| 0005 | Auth/session strategy | A short-lived in-memory access token plus a rotating httpOnly refresh cookie | SEC-03 |
| 0006 | Forecasting approach | Choose by rolling backtest: seasonal-naive/ETS baselines vs a global model on lag features vs LSTM | ML-01, ML-02 |
| 0007 | Hosting | Decide once the ML service's memory profile is known | Phase 7 |
| 0010 | Typed query layer | A typed query builder (Kysely) or Drizzle ORM over the SQL-first schema of ADR-0002, behind repositories | ARCH-01, Phase 2 |

## Template

```markdown
# NNNN — Title

- **Status:** Proposed | Accepted | Superseded by NNNN
- **Date:** YYYY-MM-DD
- **Related:** audit IDs, PRs

## Context
What problem are we solving? Which constraints and forces apply (scale, team, cost, security)?

## Options considered
1. **Option A**: pros / cons
2. **Option B**: pros / cons
3. **Do nothing**: pros / cons

## Decision
What we chose, stated plainly.

## Consequences
What becomes easier, what becomes harder, what we must now do (migrations, follow-ups, risks).
```
