# Roadmap — from thesis prototype to senior-level portfolio project

> Status and checklists: [`PROGRESS.md`](../PROGRESS.md) · Findings referenced by ID: [`AUDIT.md`](AUDIT.md) · Decisions: [`adr/`](adr/README.md)

## North star
A reviewer can **clone → `docker compose up` → log in to a seeded demo in under five minutes**, or open a live demo. Every claim in the README is backed by code, tests, and reproducible numbers. The codebase reads like it was built by someone who has shipped production systems.

## Priorities (owner's goals, 2026-12-04)
The owner is targeting **backend** and **junior ML/AI engineering** roles and wants a **deployed live demo** at the end. That decides where the effort goes:

| Area | Weight | What that means |
|---|---|---|
| Backend (Phases 1, 2, 5) | Highest | Security, data model, layering, OpenAPI, tests against real Postgres, background jobs, observability |
| ML/AI (Phase 4 + one Phase 6 item) | High | Honest evaluation, an ML service, a model card, reproducible training, plus one evaluated AI-engineering feature |
| Deployment (Phase 7, prepared all along) | High | Container-ready from Phase 0: config from env, health checks, CI-built images; a free hosting service (owner), picked once the ML memory profile is known |
| Frontend (Phase 3) | Lean | Correct and strictly typed, one data layer, no broken flows; polish only where the demo shows it |

Existing data is disposable, so the baseline migration (P0.5) starts from an empty schema.

## What "senior-level" means here
These are the things reviewers actually check:

| Signal | How this project will show it |
|---|---|
| It runs | Compose stack, migrations, seed data, live demo |
| Security judgment | RCE and authorization fixed, hardened auth, threat notes, audit gates in CI |
| Data modeling | Integer money plus currency, time zones, constraints, period budgets, split snapshots |
| Architecture | Layered API, shared contracts, ML as a service, ADRs explaining trade-offs |
| Quality | Strict types; unit, integration, E2E, and ML tests; CI on every PR |
| ML maturity | Honest framing, baselines, grouped backtests, prediction intervals, model card, `make eval` |
| Product sense | Real workflows (import, recurring, alerts), i18n, a11y, empty and error states |
| Communication | A README written for humans, a case study, a clean commit and PR history |

## Guiding principles
1. **Credibility before features.** Remove or implement anything that isn't true.
2. **Make it run anywhere** before refactoring anything.
3. **Fix with a test.** Once the harness exists, every bug fix lands with a regression test.
4. **Small, reviewable steps.** One concern per branch/PR; Conventional Commits.
5. **Decide in writing.** Significant choices get an ADR that lists the alternatives considered.
6. **Keep the thesis story.** "Thesis prototype → production system" is a strong interview narrative. Tell it in the README.

## Target architecture

```
                     ┌────────────────────────────────────┐
  Browser / PWA ───▶ │ apps/web   React + TS (strict)     │
                     │ TanStack Query · i18next · RHF+zod │
                     └─────────────────┬──────────────────┘
                                       │ HTTPS · typed client (OpenAPI / shared zod schemas)
                     ┌─────────────────▼──────────────────┐    internal HTTP    ┌───────────────────────────┐
                     │ apps/api   Express 5 + TS          │ ──────────────────▶ │ services/ml   FastAPI     │
                     │ routes → services → repositories   │                     │ budget model · forecaster │
                     │ validation · authz · structured logs│                    │ transcription · OCR       │
                     └────────┬─────────────────┬─────────┘                     │ models loaded once        │
                              │                 │                               └───────────────────────────┘
                   ┌──────────▼─────┐   ┌───────▼──────────┐
                   │ PostgreSQL     │   │ Object storage   │  (local volume in dev)
                   │ migrations+seed│   │ avatars/receipts │
                   └────────────────┘   └──────────────────┘
   Worker (same codebase as the API): account purge · budget alerts · weekly digest
```

## Target repository layout
```
aura-finance/
├── apps/
│   ├── web/                 # React SPA (today: src/)
│   └── api/                 # Express API (today: Backend/)
│       └── src/{routes,controllers,services,repositories,middleware,config,jobs}
├── services/
│   └── ml/                  # FastAPI: app/, models/, training/, tests/
├── packages/
│   └── shared/              # zod schemas + TS types (API contract), categories, money utils
├── db/                      # versioned migrations + seed
├── infra/                   # Dockerfiles, compose, deploy config
├── docs/                    # AUDIT, ROADMAP, adr/, architecture, API, ML model card
└── .github/workflows/       # CI
```
Migrate with the **strangler pattern**: move one module at a time behind passing tests, never a big-bang rewrite.

## Phases

| # | Phase | Goal | Exit criteria | Size |
|---|---|---|---|---|
| 0 | Stabilize | Runs anywhere; no known RCE; no false claims | Fresh clone → `docker compose up` → demo login on Linux; build and typechecks green | S |
| 1 | Security & correctness | Close the high-severity SEC/BUG findings | A regression test per fix; AUDIT §5 checklist passes | M |
| 2 | Backend architecture | Layered, typed, documented API on a sound data model | No SQL in routes; OpenAPI published; integration tests on real Postgres | L |
| 3 | Frontend | Strict, consistent, fast, accessible SPA | Strict TS; one data layer; Lighthouse ≥ 90 | M |
| 4 | ML done right | Honest, evaluated, served ML | `make eval` reproduces every README number; ML tests in CI | L |
| 5 | Quality gates | Tests and CI/CD everywhere (starts in Phase 1) | Green CI required to merge; ≥ 80% coverage on domain logic | M, ongoing |
| 6 | Product depth | 2–3 features that show domain depth | Spec, tests, and docs per feature | M each |
| 7 | Ship & showcase | Live demo and story | Live URL, demo account, badges, case study | S–M |

Sizes: **S** ≈ a few focused sessions · **M** ≈ 1–2 weeks part-time · **L** ≈ 2–4 weeks part-time.

### Phase 0 — Stabilize (first)
**Why first:** today nobody can run the project, and it contains an RCE. Every later improvement is invisible if a reviewer can't start it.

**Key moves:**
- Fix the import casing (RUN-02).
- Patch shell execution (SEC-01).
- Baseline migration and seed (RUN-01).
- Compose setup (RUN-04).
- `PYTHON_BIN` and pinned requirements (RUN-03).
- Remove fabricated metrics and correct the README (CRED-01, CRED-02).
- Update dependencies (SEC-04).

### Phase 1 — Security & correctness
- Group authorization and invitations (SEC-02).
- Real transactions (BUG-01).
- Purge job and FK actions (BUG-02).
- Validation and an error envelope (ARCH-03, SEC-06).
- Auth hardening (SEC-03) and upload hardening (SEC-05).
- Parser fixes (BUG-05, BUG-07, BUG-08).

Start the test harness here so every fix ships with a test.

### Phase 2 — Backend architecture
- Monorepo (ADR-0001) and a typed query layer (ADR-0010) over the SQL migrations of ADR-0002.
- Layering (ARCH-01).
- Money and currency model (ADR-0004, BUG-06); time zones (BUG-09).
- Group split snapshots (BUG-03); period budgets (BUG-10).
- N+1 fixes and pagination (ARCH-09).
- Jobs out of the web process (ARCH-05).
- Structured logging and health checks (ARCH-10).
- OpenAPI.

### Phase 3 — Frontend
- Strict TypeScript (ARCH-08).
- A typed API client with TanStack Query everywhere (ARCH-06).
- The new auth flow (SEC-03).
- Split up `Settings.tsx`; move domain logic out of `src/data/` (ARCH-07).
- Code-split the heavy routes; error boundaries and empty/loading states.
- i18n completeness, including API error codes (ARCH-11).
- Period bug fixes (BUG-10).
- A decision on the PWA (ARCH-12).

### Phase 4 — ML done right (the differentiator)
1. Honest naming: rules vs models (ML-03).
2. An ML service with models loaded once, typed schemas, and versioned artifacts (ARCH-04, ADR-0003).
3. Better data, grouped cross-validation, rolling backtests, and baselines (ML-01).
4. A forecaster chosen by backtest, with prediction intervals as the only "confidence" (ML-02, CRED-02, ADR-0006).
5. **Implement the α-smoothing budget controller for real**, with tests and an in-app "why this budget?" explanation (CRED-01). It is the thesis contribution; make it visible and true.
6. A labeled evaluation set for the EN/TR/DE classifier, with per-class precision/recall (ML-04).
7. A model card, plus `make train` and `make eval`.

### Phase 5 — Quality gates (continuous from Phase 1)
- Tests: Vitest (web and API), supertest plus a real Postgres (Testcontainers), Playwright for signup → expense → budget → group split, pytest for ML.
- GitHub Actions: lint → typecheck → test → build → image build → audit.
- Prettier, lint-staged, and commitlint; Dependabot; branch protection.

### Phase 6 — Product depth (choose 2–3)
- LLM-assisted extraction for voice and receipt input, behind a feature flag and evaluated against the rule-based parser on the ML-04 labeled set (accuracy, latency, cost per request). This is the strongest pick for ML/AI roles, and it follows the "Honest AI" rule: it ships only with its numbers.
- CSV/OFX import with de-duplication.
- Recurring transactions and subscriptions.
- Budget alerts and a weekly digest (this makes the notification settings real; ARCH-12).
- Multi-currency with dated FX rates.
- Receipt storage and server-side OCR.
- Export, and account deletion done right.

### Phase 7 — Ship & showcase
- Hosting ADR (ADR-0007) and a seeded read-only demo.
- Error tracking and uptime monitoring.
- A README rewrite: problem → architecture → trade-offs → real metrics → GIF → live link.
- A case study: "From thesis prototype to production system".

## Library candidates
These are named so the plan is concrete. Each is confirmed (current docs checked) in an ADR before adoption.
- **API:** zod (validation), pino (logging), helmet (security headers), express-rate-limit, an OpenAPI generator.
- **Data:** migrations with node-pg-migrate (adopted, ADR-0002); query layer Kysely or Drizzle, decided in ADR-0010.
- **Tests:** Vitest (adopted for the API, ADR-0008), supertest, Testcontainers, Playwright, pytest.
- **ML:** FastAPI + pydantic, scikit-learn, statsmodels (ETS baselines), faster-whisper or openai-whisper.

## Risks & mitigations
| Risk | Mitigation |
|---|---|
| Scope creep / "rewrite everything" | Phases gate each other; Phase 6 is pick 2–3; strangler-pattern migration |
| Whisper is too heavy for free hosting | A smaller model or CPU-optimized runtime, or voice disabled in the public demo with a recorded GIF |
| Synthetic data limits ML claims | State it in the model card; evaluate generalization honestly; optionally a public dataset |
| Breaking the working UI during refactors | E2E smoke tests before Phase 2; migrate one module at a time |
| Limited time | Every phase leaves the project better and demoable — stopping anywhere is still progress |
