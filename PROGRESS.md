# PROGRESS — Aura Finance

> Living tracker. Update at the end of every session: tick tasks, add a session-log entry, set "Next".
> Plan: [`docs/ROADMAP.md`](docs/ROADMAP.md) · Findings: [`docs/AUDIT.md`](docs/AUDIT.md) · Decisions: [`docs/adr/`](docs/adr/README.md)

**Last updated:** 2026-12-06 · **Current phase:** 0 — Stabilize (5 of 12 done) · **Branch:** `feat/p0.5-migrations-seed` (local, uncommitted; P0.1–P0.4 are in `main` via PRs #4 and #5)
**Aim:** backend and junior ML/AI engineering roles; finish with a deployed live demo (owner, 2026-12-04).

## Health snapshot

| Check | Baseline (2026-12-04) | Now (Session 5) | Target |
|---|---|---|---|
| `npm run build` on Linux | ❌ fails — import casing (RUN-02) | ✅ passes | ✅ |
| Web typecheck (current loose config) | ❌ 2 errors | ✅ 0 | ✅ 0 with `strict: true` |
| Web typecheck under full `strict` | 8 errors | 4 | 0 |
| API typecheck (`strict`) | ✅ 0 errors | ✅ 0 (now includes tests) | ✅ |
| ESLint | ❌ 110 problems (94 errors, 16 warnings; 85 are `no-explicit-any`) | 104 (88 errors, 16 warnings) | 0 |
| Automated tests | ❌ none | API: 17 (Vitest; 6 run against a real PostgreSQL 17 via Testcontainers) · ML: 2 (pytest) · web: none | unit + integration + E2E + ML |
| `npm audit --omit=dev` | ❌ web 17 (1 critical, 8 high) · API 7 (1 critical, 4 high) | API 7 (unchanged) · web not re-run | 0 high/critical |
| Fresh-DB bootstrap | ❌ `User` table never created (RUN-01) | ✅ `npm run db:migrate` + `npm run db:seed` on an empty PostgreSQL 17 → demo login works; Compose still missing (P0.6) | `docker compose up` works |
| Python ML environment | — | ✅ uv + `uv.lock`, Python 3.12, scikit-learn 1.6.1: the model loads and reproduces its documented metrics · voice: Whisper installs and runs on CPU; `ffmpeg` missing on this machine | pinned requirements, works in Docker |
| CI / Docker | ❌ none / none | ❌ no CI, no Compose yet; `docker` works in WSL (Docker Desktop 29.8) | GitHub Actions + Compose |
| Git working tree | ✅ clean via `.gitattributes` (was 118 CRLF-only files) | ✅ | ✅ |

## Phase 0 — Stabilize: runs anywhere, no RCE, no false claims
- [x] P0.1 Fix import casing in `src/pages/Loans.tsx:30`; confirm `npm run build` on Linux (RUN-02) — Session 2, `54bd91d`
- [x] P0.2 Delete dead `src/data/mockData.ts` (+ unused mocks) so the web typecheck is green (ARCH-07) — Session 2, `80cac2e`
- [x] P0.3 Patch shell injection: server-generated filenames + `execFile` argument arrays at both `exec` sites, with regression tests (SEC-01) — Session 2, `fdc0286`
- [x] P0.4 Python environment (RUN-03): `PYTHON_BIN` + a uv project in `AI/` (`pyproject.toml`, `uv.lock`, Python 3.12, `scikit-learn==1.6.1`, Whisper as the `voice` extra on CPU-only PyTorch); `predict_v2.py` refuses a mismatched scikit-learn; pytest — Session 4, `7a6816f` (PR #5, ADR-0009). Voice still needs the system `ffmpeg`
- [x] P0.5 Baseline migration: full schema incl. `User`, correct FK actions; idempotent seed (categories + demo user with 12 months of data). Starts from an empty schema — existing data is disposable (RUN-01, BUG-02) — Session 5, branch `feat/p0.5-migrations-seed` (ADR-0002)
- [ ] P0.6 `docker-compose.yml` (postgres, api, web) + web `.env.example` (`VITE_API_URL`) (RUN-04)
- [ ] P0.7 `useExpenses` → `API_BASE`; clear the React Query cache on login/logout (BUG-04)
- [ ] P0.8 Remove fabricated metrics: "98%", "0.8s", literal confidences (CRED-02)
- [ ] P0.9 README truth pass: ports, Node version, endpoints, unimplemented claims marked "planned" (CRED-01, RUN-04)
- [ ] P0.10 `npm audit fix` in both apps; drop unused/misplaced deps; rename web package (SEC-04, HYG-02)
- [ ] P0.11 Placeholder for the IP in `src/lib/api.ts:10`; fix favicon/title in `index.html` (HYG-04, HYG-05)
- [ ] P0.12 Delete merged branches (`AI-Optimization`, `mechatronic`, `refactor/backend`); owner decides on `phone` + `copilot/*` (HYG-06)
- **Done when:** fresh clone → `docker compose up` → log in as the demo user on Linux; build and both typechecks are green.

## Phase 1 — Security & correctness
- [x] Test harness: Vitest in the API (`cd Backend && npm test`), tests next to the code as `*.test.ts` — Session 2, `4b7817c` (ADR-0008)
- [ ] Route tests (supertest, or `fetch` against an ephemeral server as `upload.test.ts` does); Vitest for web domain logic (`calculateDebts`, `getUserBalance`)
- [ ] ESLint guard banning `exec`/`execSync` imports in `Backend/` — owner adds it (snippet under Notes; the ECC config-protection hook blocks agent edits to `eslint.config.js`)
- [ ] Membership guard on every group-scoped route + `POST /expenses` `groupId`; invitations instead of silent adds; no email enumeration (SEC-02)
- [ ] Real transactions with a dedicated client + `withTransaction()` helper (BUG-01)
- [ ] Purge job: ✅ FK actions (P0.5) · ☐ per-user error handling · ☐ decide `is_active` policy in `protect` (BUG-02, SEC-03)
- [ ] zod validation on every route; central error handler + error codes; no `error.message` to clients (ARCH-03, SEC-06)
- [ ] helmet-style headers, CORS allow-list, auth rate limiting, server-side password policy (SEC-03)
- [ ] Upload hardening (SEC-05): ✅ server-side names + MIME allow-lists, SVG rejected · ☐ magic-byte check · ☐ `nosniff` · ☐ configurable public URL instead of `localhost:5001`
- [ ] Information leakage (SEC-06): ✅ transcripts no longer logged; Python errors no longer reach clients · ☐ `details: error.message` in the other routes · ☐ remove `/debug/routes`
- [ ] Locale-aware amount parsing for voice/receipts with table-driven tests (BUG-05)
- [ ] Preferences partial update (BUG-07); null-description crash in insights (BUG-08)
- **Done when:** every fix has a regression test; the security checklist in `docs/AUDIT.md` §5 passes.

## Phase 2 — Backend architecture
- [ ] ADRs 0001, 0003, 0004, 0010 written and accepted (monorepo, ML boundary, money, typed query layer); 0002 (migrations) ✅ Session 5
- [ ] Monorepo: `apps/web`, `apps/api`, `services/ml`, `packages/shared`
- [ ] Layering: routes → controllers → services → repositories; validated config module (ARCH-01)
- [ ] Money as integer minor units + currency per account/transaction (BUG-06)
- [ ] Time zones: `TIMESTAMPTZ`/`DATE`, user time zone, month bucketing in SQL (BUG-09)
- [ ] Group domain: per-expense participants snapshot, split types, settlements (BUG-03)
- [ ] Period-scoped budgets (BUG-10)
- [ ] Remove N+1 queries; pagination + filtering (ARCH-09)
- [ ] Jobs out of the web process (ARCH-05); structured logs + request IDs; `/healthz` + `/readyz` (ARCH-10)
- [ ] OpenAPI from schemas + Swagger UI
- **Done when:** no SQL in route files; OpenAPI published; integration tests run against real Postgres.

## Phase 3 — Frontend (kept lean for backend/ML roles)
- [ ] `strict: true`; zero `any` (ARCH-08)
- [ ] Typed API client; all server state via TanStack Query with user-scoped keys (ARCH-06)
- [ ] Auth: in-memory access token + httpOnly refresh cookie; global 401 handling; revalidate on load (SEC-03)
- [ ] Split `Settings.tsx`; move domain logic out of `src/data/` (ARCH-07, ARCH-08)
- [ ] Route-level code splitting (tesseract.js, recharts); error boundaries; empty/loading states; a11y pass
- [ ] i18n: map API error codes to keys; parity check in CI; fill the DE gaps (ARCH-11)
- [ ] Dashboard month filter; Budget month navigation; theme sync (BUG-10, ARCH-12)
- [ ] PWA: configure properly or remove `vite-plugin-pwa` (ARCH-12)
- **Done when:** strict typecheck green; Lighthouse ≥ 90 for performance, accessibility, best practices.

## Phase 4 — ML done right (the differentiator)
- [ ] Honest naming: rules vs models across UI + API (ML-03)
- [ ] `services/ml` (FastAPI): models loaded once, typed schemas, versioned artifacts (ARCH-04)
- [ ] Better synthetic data + documented limitations (ML-01)
- [ ] Grouped-by-user CV + rolling-origin backtests vs naive / seasonal-naive / ETS baselines (ML-01)
- [ ] Forecaster chosen by backtest; exclude partial months; prediction intervals as the only "confidence" (ML-02, CRED-02)
- [ ] Implement the α-smoothing budget controller for real, with tests and an in-app explanation (CRED-01)
- [ ] Labeled eval set for the EN/TR/DE classifier; per-class precision/recall (ML-04)
- [ ] Model card; `make train` / `make eval` reproduce every number in the README
- **Done when:** README metrics are reproducible with one command; ML tests run in CI.

## Phase 5 — Quality gates & CI/CD (continuous from Phase 1)
- [ ] Integration tests with a real Postgres (Testcontainers; started in P0.5: `Backend/src/db/*.test.ts`); Playwright E2E (signup → expense → budget → group split); pytest
- [ ] GitHub Actions: lint → typecheck → test → build → image build → audit
- [ ] Prettier + lint-staged pre-commit; commitlint; Dependabot/Renovate; branch protection (ARCH-13)
- **Done when:** a green CI run is required to merge; ≥ 80% coverage on domain logic.

## Phase 6 — Product depth (pick 2–3)
- [ ] LLM-assisted extraction for voice/receipt input behind a feature flag, evaluated against the rule-based parser on the ML-04 labeled set (accuracy, latency, cost per request) — strong signal for ML/AI roles
- [ ] CSV/OFX bank import with de-duplication
- [ ] Recurring transactions & subscription manager
- [ ] Budget alerts + weekly digest (makes notification settings real — ARCH-12)
- [ ] Multi-currency with dated FX rates
- [ ] Receipt storage + server-side OCR
- [ ] Data export + account deletion done right

## Phase 7 — Ship & showcase (the finish line)
- [ ] Hosting ADR (a free service — owner, 2026-12-04); deploy web + API + ML + Postgres
- [ ] Seeded read-only demo account
- [ ] Error tracking + uptime monitoring
- [ ] README for reviewers (architecture, trade-offs, real metrics, GIF, live link) + case-study write-up

## Decisions
| ADR | Decision | Status |
|---|---|---|
| — | Target roles: backend + junior ML/AI engineer. Weight Phases 1, 2, 4, 5 and the deployment; keep Phase 3 lean | Owner, 2026-12-04 |
| — | Existing database data is disposable: the baseline migration (P0.5) starts from an empty schema, no data migration | Owner, 2026-12-04 |
| — | Finish with a deployed live demo; keep everything container-ready from Phase 0 | Owner, 2026-12-04 |
| — | Deploy later, on a free hosting service: the public demo must fit free-tier limits (voice input may be off there) | Owner, 2026-12-04 |
| [0002](docs/adr/0002-schema-migrations.md) | Schema migrations: versioned SQL files applied by node-pg-migrate as a separate step; no DDL at API startup; tested on a real PostgreSQL | Accepted |
| [0008](docs/adr/0008-test-runner-vitest.md) | Vitest as the test runner (API now, web later) | Accepted |
| [0009](docs/adr/0009-python-environment-uv.md) | Python environment: a uv project (`pyproject.toml` + `uv.lock`) instead of a hand-pinned `requirements.txt` | Accepted |

## Open questions for the owner
1. Keep the "Aura Finance" name and EN/TR/DE as first-class languages?
2. Roughly how many hours per week can you put in? (Used to size phases.)
3. Commit `26cf963` added `CLAUDE.md` and `Proress.md` to `.gitignore`. Both files are already tracked, so the ignore has no effect, and `Proress.md` looks like a typo for `PROGRESS.md`. Should they leave the repository (`git rm --cached`, keeping the local copies)? `docs/ROADMAP.md` and `docs/AUDIT.md` link to `PROGRESS.md`, so those links would break on GitHub.

## Notes
- Optional tidy-up: the remaining CRLF files are still CRLF on disk (Git treats them as clean). To rewrite them as LF:
  `git ls-files --eol | grep 'w/crlf' | cut -f2 | xargs -d '\n' sed -i 's/\r$//'`
- ESLint guard for SEC-01, to add as one more config object in `eslint.config.js`:
  ```js
  {
    files: ["Backend/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: ["child_process", "node:child_process"].map((name) => ({
          name,
          importNames: ["exec", "execSync"],
          message: "exec() runs a shell. Use runPythonScript() from src/lib/python.ts, or execFile/spawn with an argument array (SEC-01).",
        })),
      }],
    },
  },
  ```
- The dev-only audit findings in the API (`picomatch` ≤ 2.3.1, `minimatch`, `brace-expansion`) come from `ts-node-dev`, not from Vitest.
- GitHub "About" text given to the owner on 2026-12-04. Keep the README's opening consistent with it, and add a topic only once its feature exists (e.g. `docker`, `fastapi`, `github-actions` later):
  - Description: "AI-assisted personal and shared finance tracker: add expenses by voice (Whisper), receipt OCR or a form; get ML budget suggestions (scikit-learn); split group costs and track loans. React + TypeScript, Express, PostgreSQL, Python. EN/TR/DE."
  - Topics: `personal-finance` `expense-tracker` `budgeting` `expense-splitting` `fintech` `machine-learning` `scikit-learn` `python` `speech-to-text` `whisper` `ocr` `nodejs` `express` `typescript` `postgresql` `rest-api` `react` `tailwindcss` `i18n` `full-stack`

## Session log

### 2026-12-06 — Session 5: P0.5 baseline migration and demo seed
**Owner asked:** "pr merged , continue with the development with a full focus". PR #5 (P0.4) is in `main` as `7a6816f`; RUN-03 now cites it. `main` also gained PR #2 (CodeRabbit config, PR template).

**Found**
- The `User` table's DDL never existed in the repo: it came from Prisma migrations that were never committed (only `prisma.config.ts` is in history). Its columns were rebuilt from what the routes read and write.
- `node-pg-migrate` 9 is ESM-only and its `types` entry doesn't resolve under the API's `moduleResolution: node`, so code runs its CLI instead of importing it.

**Did** (branch `feat/p0.5-migrations-seed`, nothing committed)
- `Backend/migrations/0001_baseline-schema.sql`: the whole schema from an empty database, `User` included. Every FK to `User` has an `ON DELETE` action (`CASCADE`; `SET NULL` for `Group."createdBy"`); FKs from `Expense`/`Budget` to `Category`; `NOT NULL`/`CHECK` constraints matching the web client's rules; UUID defaults; `TIMESTAMPTZ` for event times. The 8 categories ship in the migration because FKs point to them. `Expense.date` stays `TIMESTAMP` until BUG-09.
- npm scripts `db:migrate`, `db:migrate:down`, `db:migrate:create` (SQL files, `NNNN_` names), `db:seed`.
- `src/db/seed.ts`: two demo accounts (`demo@example.com`, `sam@example.com`, password `demo1234`); 12 months plus the current month to date of expenses with seasonal patterns (fixed-seed generator, integer cents, UTC calendar); 8 budgets; a shared group with both members; two loans; preferences. One transaction; idempotent; touches only the demo accounts.
- The API no longer runs DDL at startup: `initDatabase()` removed (−146 lines).
- `src/test/postgres.ts` (Testcontainers helper, not built) and two integration test files; ADR-0002; README setup step 3; `CLAUDE.md` (layout, commands, a schema rule; RUN-01 and Docker blockers removed); `Backend/.env.example`; AUDIT: RUN-01 ✅, ARCH-02 ✅, BUG-02 🟡, RUN-03 hash. `docs/adr/README.md`: 0002 written, 0010 (typed query layer) queued; ROADMAP points to both.

**Verified**
- TDD for BUG-02: on the old schema (`initDatabase()` DDL from `main` in a throwaway PostgreSQL 17) the purge job's `DELETE FROM "User"` fails with `Budget_userId_fkey`; on the new schema the test passes.
- The seed tests failed against an empty stub, then passed. The two guard tests were checked by breaking the seed on purpose: unseeded randomness fails the idempotency test, and deleting every user's rows fails the "other users untouched" test.
- API: typecheck 0, 17/17 tests (6 on real PostgreSQL 17), build ✅ with no tests or helpers in `dist/`. ESLint 106 → 104 (the remaining 3 in `app.ts` are the pre-existing `/debug/routes` `any`s).
- End to end on an empty PostgreSQL 17 container: `db:migrate` → `db:seed` twice (same 364 expenses) → `npm run dev` with no DDL → register 201, demo login, and `/auth/me`, `/categories`, `/expenses`, `/budget`, `/groups`, `/loans`, `/ai/insights`, `/budget/optimize` (the real model through `PYTHON_BIN`), `/expenses/forecast` all 200.

**Seen, not fixed** (existing findings, now visible with real data)
- `GET /expenses` returns a seeded `2026-12-05` as `2026-12-04T23:00:00.000Z`: `Expense.date` is `TIMESTAMP`, and `pg` reads it in the process time zone (Europe/Berlin here) → BUG-09.
- `/expenses/forecast` answers `"confidence": 95, "modelUsed": "LSTM"` → CRED-02 / ML-02 (P0.8).
- `/budget/optimize` suggests roughly 2–3× the seeded monthly spending (e.g. entertainment 576 against ~180). Not investigated → ML-01 (Phase 4).

**Not verified:** the web app against the seeded API in a browser (no `src/` changes; web typecheck and build not re-run).

**Next:** commit this branch and open a PR (owner) → P0.6 Compose: postgres, a one-shot migrate service, optional seed, API image (Node 22 + uv venv; `ffmpeg` only with voice), web build served statically with `VITE_API_URL`, plus a web `.env.example`.

### 2026-12-06 — Session 4: P0.4 Python environment
**Owner asked:** "continue with the development". PR #4 had merged P0.1–P0.3 into `main` with a merge commit, so the hashes `docs/AUDIT.md` cites still hold.

**Found**
- The pickle was written by scikit-learn **1.6.1** (the `_sklearn_version` stamp in every estimator) with NumPy 2.x (it references `numpy._core`). scikit-learn 1.9.1 can't load it at all (`No module named '_loss'`); 1.7.2 loads it with only a warning.
- scikit-learn 1.6.1 has no wheels for Python 3.14, the system `python3`. The machine has no `pip`/`ensurepip`, but has `uv` 0.13.12. No `ffmpeg`; `docker` isn't reachable (Docker Desktop's WSL integration is off).

**Did** (branch `chore/p0.4-python-env`, nothing committed)
- `AI/` is a uv project (ADR-0009): `pyproject.toml`, a universal `uv.lock` (40 packages, hashes), `.python-version` 3.12. Core: `scikit-learn==1.6.1`, NumPy 2.x, pandas `<3`, joblib. `voice` extra: openai-whisper 20250625 + torch 2.15.0+cpu from the PyTorch CPU index; `triton` (286 MB GPU compiler, used by Whisper only for CUDA) excluded. `dev` group: pytest.
- `predict_v2.py`: `load_model()` turns scikit-learn's `InconsistentVersionWarning` into an error, so a mismatched install fails (logged by `budget.routes.ts`, generic 500 to clients) instead of predicting silently.
- `AI/tests/test_predict_v2.py`: the version guard, plus a subprocess smoke test of the script with the committed model.
- README (Python lines only), `Backend/.env.example` (`PYTHON_BIN` → `AI/.venv/bin/python`), `CLAUDE.md` (commands, environment, blockers, a scikit-learn pin rule), `.gitignore` (`.venv/`, `__pycache__/`, `.pytest_cache/`), RUN-03 ✅ in `docs/AUDIT.md`.

**Verified**
- With the locked environment (NumPy 2.5.5, SciPy 1.18.1) the committed model reproduces its documented test metrics exactly: MAE 90.98, R² 0.94 on the 2025 split, using `train_model_v2.py`'s own functions.
- TDD: the version test failed against the unguarded loader (`DID NOT RAISE`; scikit-learn only warned), then passed. Under a real scikit-learn 1.7.2 the script now returns `{"error": "Trying to unpickle estimator … from version 1.6.1 when using version 1.7.2 …"}`.
- `predict_v2.py` through the compiled `runPythonScript()` with `PYTHON_BIN=AI/.venv/bin/python` returns all 8 categories.
- A fresh copy of `AI/` (only the files git would commit) → `uv sync --frozen` → `uv run pytest`: 2 passed. API: typecheck 0, 11/11 tests, build ✅.
- Whisper `base` transcribes on CPU (8.9 s including the 139 MB model download) without importing triton. Sizes: core venv 256 MB; with voice 1.3 GB.

**Not verified:** voice end to end. `transcribe.py` stops at `No such file or directory: 'ffmpeg'` (exit 1, JSON error) because `ffmpeg` isn't installed here. Web build and ESLint weren't re-run (nothing in `src/` changed).

**Next:** commit this branch and open a PR (owner) → enable Docker Desktop's WSL integration for this distro, and optionally `sudo apt install ffmpeg` (owner) → P0.5 + P0.6 (baseline migration + seed + Compose, from an empty schema; the API image needs `uv` and `ffmpeg`).

### 2026-12-05 — Session 3: Phase 0 work committed and pushed
**Owner asked:** "commit and push all the changes to github".

**Did**
- Re-ran the checks before committing: API typecheck 0, 11/11 tests, API build (no tests in `dist/`), web typecheck 0, web build ✅.
- Scanned the 24 files for secrets, email addresses and local paths: none. The only match is the placeholder `DATABASE_URL` in `Backend/.env.example`.
- Six commits on `chore/phase-0-stabilize`, pushed to GitHub: `f067773` LF line endings + Node 22 · `54bd91d` RUN-02 · `80cac2e` ARCH-07 cleanup · `4b7817c` Vitest + ADR-0008 · `fdc0286` SEC-01 with its tests · then these docs, last so `docs/AUDIT.md` can name the fix commits.
- WSL has no git identity or credential helper. The commits use the identity from the earlier history, and the push went through the Windows Git Credential Manager, both passed per command; git config is unchanged.

**Next:** merge the branch into `main` with a merge commit — squash or rebase would change the hashes `docs/AUDIT.md` cites (owner) → P0.4 (venv + pinned requirements; check which scikit-learn version saved the model) → P0.5 + P0.6 (baseline migration + seed + Compose, from an empty schema).

### 2026-12-04 — Session 2: owner goals, P0.1–P0.3
**Owner answers:** targeting backend + junior ML/AI engineering roles; existing DB data can be discarded; deploy a live demo at the end. Recorded under Decisions; `docs/ROADMAP.md` gained a "Priorities" section.

**Did** (branch `chore/phase-0-stabilize`, nothing committed)
- P0.1: `Loans.tsx` import casing → the web build passes on Linux. `forceConsistentCasingInFileNames` already defaults to `true` in the installed TypeScript 5.8.3, so the lasting guard is a Linux build in CI.
- P0.2: deleted `src/data/mockData.ts` and the unused `mockMembers`, `mockGroups`, `mockMonthlyBudget`, `monthlySpendingHistory`, `getStatusColor`, `formatCurrency`. Kept `mockBudgetCategories`: despite its name it is the default category list `Budget.tsx` starts from.
- P0.3 (SEC-01):
  - `Backend/src/lib/python.ts`: `runPythonScript()` runs scripts with `execFile` and an argv array; `PYTHON_BIN` (default `python3`); timeout; output cap; `PythonScriptError` whose details stay in server logs.
  - `Backend/src/middleware/upload.ts`: `createUpload()` names every file `<prefix><uuid><ext>`, with the extension from a MIME allow-list. The voice upload moved here from the route. Avatars accept JPEG/PNG/WebP/GIF only, which also closes the `.html`/`.svg` avatar path (SEC-05).
  - Routes: transcripts are no longer logged; Python errors no longer reach clients; the predict call has a 30 s timeout.
- Vitest 5.1.2 in the API (ADR-0008): `npm test`, `npm run typecheck`; `tsconfig.build.json` keeps tests out of `dist/`. `PYTHON_BIN` added to `Backend/.env.example`.

**Verified**
- Web: typecheck 0 errors; Linux build ✅; full-strict probe 8 → 4. API: typecheck 0; build ✅ with no tests in `dist/`; 11/11 tests pass.
- The tests catch the old bugs: with the old `exec` string and client-filename extension re-created in scratch copies, 5 of 11 tests fail, and the shell really executed the `$(touch …)` payload.
- Real Python 3.14 through the compiled runner: `transcribe.py` received `/nonexistent/clip.$(touch …).webm` literally (no marker file created); `predict_v2.py` fails with `No module named 'joblib'` → P0.4.
- ESLint 110 → 106; no new problems in the touched files (those left there are pre-existing `catch (error: any)` and `GroupMember | any`).

**Not verified:** voice transcription and budget optimization end to end — the Python packages aren't installed and a fresh DB can't bootstrap yet (RUN-01).

**Blocked:** the ESLint `no-restricted-imports` guard — the ECC config-protection hook rejects any edit to `eslint.config.js`. Snippet under Notes.

**End of session:** the owner chose to deploy later, on a free hosting service (Decisions); wrote the GitHub "About" description and topics (Notes). Nothing committed — open question 1.

**Next:** commit this branch as focused commits (owner's call) → P0.4 (venv + pinned requirements; check which scikit-learn version saved the model) → P0.5 + P0.6 (baseline migration + seed + Compose, from an empty schema).

### 2026-12-04 — Session 1: baseline audit & project setup
**Did**
- Read the whole backend and ML module plus the frontend core; ran `npm ci`, both typechecks (plus a strict probe), ESLint, the production build, and `npm audit` on Linux (WSL2, Node 22.23.5).
- Git status: all 118 "modified" files differed only in line endings (index LF, working tree CRLF from the Windows→WSL move), with zero content changes (verified via `git diff --ignore-cr-at-eol`). Added `.gitattributes` (`* text=auto eol=lf`) → tree clean without rewriting any file.
- Created `CLAUDE.md`, `PROGRESS.md`, `docs/AUDIT.md`, `docs/ROADMAP.md`, `docs/adr/README.md`, `.gitattributes`, `.editorconfig`, `.nvmrc`.
- `.gitignore`: `docs` → `docs/thesis/` so engineering docs are tracked while thesis files stay private.

**Top findings:** SEC-01 (RCE in voice upload) · RUN-01 (no `User` table DDL) · RUN-02 (Linux build fails) · SEC-02 (group authorization) · CRED-01/02 (README claims and hardcoded metrics not backed by code) · ML-01/02 (evaluation validity, LSTM misuse).

**Next:** Phase 0 in small PRs — P0.1 + P0.2 (green build), then P0.3 (RCE), then P0.5 + P0.6 (runs from a fresh clone).
