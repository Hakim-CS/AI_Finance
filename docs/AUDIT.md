# Baseline Audit — Aura Finance

> **Date:** 2026-12-04 · **Commit:** `44f740a` (`main`) · **Scope:** whole repo — `src/` (React), `Backend/src/` (Express), `AI/` (Python), config, git.
> Finding IDs (e.g. `SEC-01`) are stable: `PROGRESS.md` and `docs/ROADMAP.md` reference them.
> When a finding is resolved, don't delete it — mark it ✅ with the commit/PR that fixed it.
> Status since the baseline is shown on each finding: ✅ fixed · 🟡 partly fixed.

## 1. Scorecard

| Area | Status | Verdict |
|---|---|---|
| Runs from a fresh clone | ❌ Not ready | No `User` table DDL; build fails on Linux; hardcoded `python` |
| Security | ❌ Not ready | Shell-injection RCE; group authorization gaps; no rate limiting or security headers |
| Correctness | ⚠️ Needs work | Illusory transactions; money, currency, and time-zone issues; parsing bugs |
| Architecture | ⚠️ Needs work | HTTP + SQL + business logic + process spawning inside route handlers; schema built at startup |
| Frontend | ⚠️ Needs work | Broad, good-looking UI; fragmented data layer, loose types, silent failures |
| ML rigor | ❌ Not ready | 5 synthetic personas; evaluation can't show generalization; LSTM misused |
| Claims vs code | ❌ Not ready | README features/metrics absent from code; hardcoded "98% accuracy" |
| Testing / CI / Ops | ❌ Not ready | No tests, CI, Docker, migrations, or structured logs |
| Product idea & scope | ✅ Solid | Multi-modal capture, shared groups, loans, three languages |

This rates **portfolio readiness**, not the thesis. As a thesis prototype the scope is impressive; as a senior-level showcase, the gaps below are what a reviewer would find first.

**Fix first:** SEC-01 · RUN-01 · RUN-02 · CRED-01 / CRED-02 · SEC-02

## 2. Method
- Read every file in `Backend/src/` and `AI/`, plus the frontend entry, router, contexts, hooks, pages, and AI components (`src/components/ui/` is generated shadcn/ui and was skimmed).
- Ran on Linux (WSL2, Node 22.23.5, Python 3.14): `npm ci` in both apps, `tsc --noEmit` in both (plus a full-strict probe for the web), `eslint .`, `npm run build`, `npm audit --omit=dev`.
- Checked library behavior against the installed code rather than memory: Express 5 router internals, `pg-pool` query semantics, `uuid` module type, tesseract.js asset source.
- Commands to reproduce are in §6.

## 3. Strengths worth keeping
- **A clear, relatable product:** manual, voice, and receipt capture; budgets; shared groups with debt simplification; loans; EN/TR/DE.
- **SQL is parameterized everywhere.** No SQL injection found. Expense and loan updates/deletes are filtered by owner.
- **The API compiles under `strict: true`** with zero errors.
- **Thoughtful touches:** a 14-day soft-delete grace period with restore; greedy debt simplification (`calculateDebts`); classifier disambiguation rules ("gas bill" vs "gas station"); about 527 i18n keys at near-parity across three languages.
- **Good ML instincts:** time-based split, explicit baselines, fixed seeds, feature-importance reporting.
- Readable code with intent-revealing comments.

## 4. Findings

Severity: 🔴 Critical (blocks running, or exploitable) · 🟠 High (wrong results, credibility, or security risk) · 🟡 Medium (architecture/quality debt) · 🔵 Low (hygiene)

### 🔴 Critical

#### ✅ RUN-01 — A fresh database cannot be bootstrapped
- **Evidence:** There is no `CREATE TABLE "User"` anywhere in the repo. `initDatabase()` starts with `ALTER TABLE "User" …` (`Backend/src/config/database.ts:20`). On an empty database that statement throws, and the catch at `:128` logs it and skips **every** remaining `CREATE TABLE`. Git history shows `Backend/prisma.config.ts` was deleted; the `User` table came from Prisma migrations that no longer exist.
- **Impact:** Nobody who clones the repo, including a reviewer or interviewer, can run it.
- **Fix:** Versioned migrations that create the complete schema, including `User`, plus an idempotent seed with a demo user. Stop running DDL at app startup.
- **Status:** ✅ Fixed 2026-12-06 on branch `feat/p0.5-migrations-seed` (commit pending). `Backend/migrations/0001_baseline-schema.sql` creates the whole schema, `User` included, applied with `npm run db:migrate` (node-pg-migrate, ADR-0002); `npm run db:seed` adds two demo accounts with a year of data; the API no longer runs DDL at startup. `src/db/migrations.test.ts` and `src/db/seed.test.ts` run against a real PostgreSQL 17 (Testcontainers). Verified end to end on an empty database: registration, demo login, and every main read endpoint.

#### ✅ RUN-02 — The production build fails on Linux
- **Evidence:** `src/pages/Loans.tsx:30` imports `@/components/loans/loanFormDialog`, but the file is `LoanFormDialog.tsx`. `npm run build` fails with `ENOENT` (verified). It only works on case-insensitive file systems (Windows, default macOS).
- **Impact:** Can't deploy to Vercel/Netlify, Docker, or GitHub Actions.
- **Fix:** Correct the import, build in CI on Linux, and enable `forceConsistentCasingInFileNames` in the web tsconfig.
- **Status:** ✅ Fixed in commit `54bd91d` (2026-12-05): import corrected; `npm run build` passes on Linux. `forceConsistentCasingInFileNames` already defaults to `true` in the installed TypeScript 5.8.3, so the lasting guard is a Linux build in CI.

#### ✅ SEC-01 — Authenticated remote code execution in the voice upload
- **Evidence:** `Backend/src/routes/expense.routes.ts:18` takes the stored file's extension from the client-supplied `originalname`. `:153` interpolates that path into a shell command string, and `:157` runs it with `exec()`. Inside double quotes a POSIX shell still performs command substitution, so shell metacharacters in the extension execute. The mimetype allow-list only checks a client-declared value.
- **Impact:** Any logged-in user can run commands as the API process: read `.env`, take the database credentials, and pivot.
- **Fix:** Generate names server-side (`crypto.randomUUID()` plus an extension from a mimetype allow-list). Invoke Python with `execFile`/`spawn` and an argument array (no shell). Long term, call an ML HTTP service (ADR-0003). `budget.routes.ts:105` uses the same `exec` pattern; its arguments are numeric today, which is fragile.
- **Status:** ✅ Fixed in commit `fdc0286` (2026-12-05). `runPythonScript()` (`Backend/src/lib/python.ts`) runs both scripts with `execFile` and an argv array. `createUpload()` (`Backend/src/middleware/upload.ts`) names files `voice_<uuid>.<ext>`, with the extension from a MIME allow-list. The regression tests (`src/lib/python.test.ts`, `src/middleware/upload.test.ts`) fail against the old code. The ML HTTP service (ADR-0003) remains the long-term boundary.

### 🟠 High

#### ✅ RUN-03 — Hardcoded `python`; unpinned Python environment
- **Evidence:** `expense.routes.ts:153` and `budget.routes.ts:105` call `python`. This dev machine, like many Linux distributions, only has `python3`. There is no `requirements.txt`/`pyproject.toml`. `budget_model_v2.pkl` is a scikit-learn pickle, which is tied to the library version that wrote it.
- **Impact:** The budget optimizer and voice input fail, and model loading can break after any `pip install`.
- **Fix:** A `PYTHON_BIN` setting (default `python3`), pinned requirements, and model metadata that records library versions. Then move to the ML service (ARCH-04).
- **Status:** ✅ Fixed 2026-12-06 in commit `7a6816f` (PR #5). `PYTHON_BIN` (2026-12-04) plus a uv project in `AI/` (ADR-0009): `pyproject.toml` + a universal `uv.lock`, Python 3.12, `scikit-learn==1.6.1` (the version stamped in every estimator of the pickle; 1.9.1 can't load it, 1.7.2 loads it with a warning), Whisper as an opt-in `voice` extra on CPU-only PyTorch. `predict_v2.py` now refuses a pickle from another scikit-learn version (`AI/tests/test_predict_v2.py` fails against the old code). With the locked environment the committed model reproduces its documented test metrics exactly. Model metadata: scikit-learn's own version stamp is enforced, and `uv.lock` records the rest. A model card and versioned artifacts follow with the ML service (ARCH-04, Phase 4). Voice still needs the system `ffmpeg` binary.

#### RUN-04 — Setup instructions are wrong and incomplete
- **Evidence:** The README says the web app runs on port 5173, but `vite.config.ts:9` sets 8080. It says Node 18+, but `uuid@13` is ESM-only and Node 18 can't `require()` it (it works on Node 22). There is no Docker/Compose setup, no seed data, and no web `.env.example`.
- **Fix:** A Compose stack, seed data, and a verified quick-start. `.nvmrc` was added on 2026-12-04; add `engines` to both packages.

#### SEC-02 — Broken access control on groups
- **Evidence:**
  - `POST /groups/:id/members` (`group.routes.ts:93`) never checks that the caller is a member of the group.
  - `POST /expenses` (`expense.routes.ts:95`) accepts any `groupId` with no membership check.
  - `POST /groups` silently adds any registered user by email, without an invitation or consent.
  - `404 User not found` lets anyone enumerate registered emails.
- **Impact:** A user who learns a group id can join it and read or write its expenses. Users can be pulled into groups and assigned debts without consent.
- **Fix:** A membership guard on every group-scoped read/write, invitations with acceptance, and uniform responses.

#### SEC-03 — Session and auth hardening gaps
- **Evidence:**
  - A 7-day JWT with no refresh or revocation is stored in `localStorage`.
  - The cached user is trusted on reload without revalidation, and there is no global 401 handling.
  - No rate limiting on `/auth/login`.
  - `cors()` allows every origin (`app.ts:26`), and no security headers are set.
  - Registration has no server-side password policy (change-password requires ≥ 6 characters).
  - `protect` (`middleware/auth.ts:15`) doesn't check `is_active`, so soft-deleted accounts keep full API access.
- **Fix:** A short-lived access token plus a rotating httpOnly refresh cookie (ADR-0005), revalidation on load, rate limiting, a CORS allow-list, security headers, and a password policy.

#### SEC-04 — Vulnerable dependencies
- **Evidence (`npm audit --omit=dev`):**
  - API, 7 total: 1 critical (`proxy-addr`); high: `body-parser`, `form-data`, `multer`, `path-to-regexp`; moderate: `qs`, `uuid`.
  - Web, 17 total: 1 critical (`cross-spawn`); 8 high, including `react-router`, `zod`, `postcss`, `lodash`, `nanoid`.
  - Fixes are reported as available for all of them.
- **Fix:** Update, and add Dependabot/Renovate plus an audit gate in CI.

#### BUG-01 — Transactions that aren't transactions
- **Evidence:** `group.routes.ts:57` sends `BEGIN`/`COMMIT`/`ROLLBACK` through `pool.query`. `pg-pool`'s `query()` checks out a client and releases it for **each** call (verified in `node_modules/pg-pool/index.js`), so the statements can run on different connections.
- **Impact:** Group creation isn't atomic, and a pooled connection can be left `idle in transaction`, holding locks.
- **Fix:** `const client = await pool.connect()`, run every statement on `client`, then `release()` in `finally`. Wrap this in a `withTransaction()` helper.

#### BUG-02 — The account purge job fails and stalls
- **Evidence:** `Budget."userId"` and `Group."createdBy"` reference `User` without `ON DELETE CASCADE` (`database.ts:25`, `:37`). So `DELETE FROM "User"` (`account.routes.ts:92`) fails for anyone who has budgets or created a group. The loop runs inside one `try`, so the first failure aborts deletion for every user after it, every hour.
- **Impact:** "Deleted" accounts are never actually deleted, which breaks a privacy expectation, and nothing reports it.
- **Fix:** Correct FK actions in migrations, handle errors per user, move the job to a worker (ARCH-05), and add a test.
- **Status:** 🟡 Partly fixed 2026-12-06 (branch `feat/p0.5-migrations-seed`): every foreign key to `User` now has an `ON DELETE` action (`CASCADE` for user-owned rows, `SET NULL` for `Group."createdBy"`, so the group stays with its other members). The regression test in `src/db/migrations.test.ts` runs the purge job's `DELETE` for a user with budgets, a group, expenses, a loan and preferences; against the old schema the same statement fails with `Budget_userId_fkey`. Open: per-user error handling in the job, and moving it to a worker (ARCH-05).

#### BUG-03 — Group splits are recomputed from *current* membership
- **Evidence:** `group.routes.ts:40` sets `splitBetween` to all current members for every expense. `GET /expenses` divides by the current member count (`expense.routes.ts:56`).
- **Impact:** Someone who joins later retroactively owes a share of every past expense, and balances shift whenever membership changes. Money is also split with floating-point division.
- **Fix:** Store participants (and split type) per expense at creation, and use integer minor units (BUG-06).

#### BUG-04 — Cross-user data leak on shared devices; hardcoded API host
- **Evidence:** `logout()` (`AuthContext.tsx:141`) never clears the React Query cache, and the `['expenses']` query key isn't user-scoped. `useExpenses.ts:19` fetches from `http://127.0.0.1:5001` instead of `API_BASE`.
- **Impact:** After logging out and back in as another user, the previous user's expenses can render until the refetch. The expense list also breaks on phone/LAN and in any deployment.
- **Fix:** `queryClient.clear()` on login and logout, user-scoped keys, and a single API client.

#### BUG-05 — Amount parsing errors in voice and receipt input
- **Evidence:**
  - Voice (`ai.service.ts:336`): the first number wins, and `,` is always treated as a decimal mark. "1,250 dollars" → 1.25; "2 coffees for 9.50" → 2.
  - Receipt (`ai.service.ts:363`): the European format "1.234,56" → 1.23. The bare `top` alternative matches inside words like "laptop", and whichever of `subtotal`/`total` appears first wins.
- **Impact:** The headline multi-modal features record wrong amounts.
- **Fix:** Locale-aware number parsing (decimal and thousands separators by language), preferring the amount nearest money cues or currency symbols; word boundaries; `total` priority. Add table-driven tests per language.

#### BUG-06 — Currency is a display preference, not data
- **Evidence:** Amounts are stored without a currency. `currency` exists only in `UserPreferences` (`database.ts:79`), and `formatAmount` just relabels the numbers.
- **Impact:** Switching USD → TRY relabels all history without converting it. The ML model, trained on USD-scale incomes, gets out-of-distribution inputs for other currencies.
- **Fix:** Store a currency per account/transaction (ADR-0004), convert with FX rates for reporting, and normalize model inputs.

#### CRED-01 — README claims the code doesn't back up
- **Evidence:**
  - "Exponential smoothing controller (α=0.7)" and "68.5% reduction in budget instability": no smoothing exists in the live code. `grep -i 'alpha\|smooth'` finds only chart styling. The simulation scripts and charts were deleted (`af38f29`, `ea7de56`).
  - `model_comparison.py`, `evaluation_results.json`, and `charts/` are cited but absent.
  - API table: `POST /budgets/optimize` is really `GET /budget/optimize`, and `GET /ai/forecast` is really `GET /expenses/forecast` (`ai.routes.ts:396`).
  - "No cloud dependency": tesseract.js loads its worker script from `cdn.jsdelivr.net` by default.
  - Receipt OCR claims EN/TR/DE but loads only `tur+eng` (`ReceiptUpload.tsx:57`).
- **Impact:** An interviewer who opens the code finds the headline features missing. That is the most damaging kind of portfolio issue.
- **Fix:** Make each claim true (implement and evaluate the controller; it is the thesis contribution) or mark it "planned". Every quoted number should be reproducible via `make eval`.

#### CRED-02 — Fabricated metrics in the UI and API
- **Evidence:** `AIFeatureHighlight.tsx:150` renders a hardcoded "98%" labelled accuracy, followed by "0.8s" analysis time. `AIRecommendations.tsx:83` and siblings hardcode confidences of 98/100/90/100. `ai.routes.ts:73` and nearby insights return literal confidences (80–100). The forecast's "confidence" is `min(95, 40 + 8 × months)`.
- **Fix:** Remove them now. Reintroduce only computed metrics (backtest error, prediction intervals), each with a tooltip explaining it.

#### ML-01 — The evaluation can't show generalization to real users
- **Evidence:**
  - The training data is 5 synthetic personas × 36 months. Each persona has a constant income (2,800 / 5,500 / 8,500 / 13,000 / 22,000), so `income` is effectively a persona id.
  - Monthly noise is drawn independently each month (`generate_training_data.py:330`), so last month says little about next month beyond the persona's level and season.
  - The time split tests the *same* 5 personas, and R² is pooled across very different spending scales, which inflates it.
  - The "average baseline" uses `df.groupby("user_id")[cat].mean()` over **all** years, including the 2025 test year (`train_model_v2.py:265`), contradicting its own docstring.
  - Stale comment at `:101`: "55 rows remain" (actually 175).
- **Impact:** "MAE $90.98, R² 0.94" describes memorizing five generated personas, not predicting a new user's spending. The win over the last-month baseline is largely an artifact of the independent noise.
- **Fix:**
  - A richer generator (many personas sampled from distributions, autocorrelation, shocks).
  - Grouped-by-user cross-validation plus rolling-origin backtests.
  - Per-category MAE/sMAPE against naive and seasonal-naive baselines, computed without leakage.
  - Documented limitations in a model card.

#### ML-02 — The LSTM/RNN forecaster is misused
- **Evidence** (`Backend/src/services/ai.service.ts`, `ai.routes.ts`):
  - The sequence length is 1 (`:29`), so the recurrent state is never used; it's effectively a small non-linear AR(1) fit.
  - It trains per request on 2–12 monthly points for 250 epochs (`:62`), using the pure-JS TF.js backend on the API's event loop.
  - The cache (`:38`) reuses a model trained under a different min/max normalization. It is invalidated only on `POST /expenses` (not on edit or delete), evicted models are never `dispose()`d (a tensor memory leak), and it is unbounded.
  - The current partial month is fed in as a full month, biasing forecasts downward early in each month.
  - The label is wrong at exactly 5 months: an LSTM is trained (`:52`) but the API reports "SimpleRNN" (`ai.routes.ts:464`).
- **Fix:** Exclude the partial month. Evaluate simple baselines (seasonal naive, ETS) and a global model on lag features across users. Serve the winner from the ML service and report prediction intervals.

### 🟡 Medium

#### SEC-05 — Upload hardening
- **Evidence:**
  - The avatar extension comes from the client filename, and the type check trusts the client mimetype (`middleware/upload.ts:12`).
  - Files are served from the API origin (`/avatars`), so active content such as SVG/HTML could be stored and served.
  - Avatar URLs are hardcoded to `http://localhost:5001` (`auth.routes.ts:154`).
  - Handlers make synchronous `fs` calls, and local-disk storage isn't container-friendly.
- **Fix:** Allow-list raster types by magic bytes, generate names server-side, send `X-Content-Type-Options: nosniff`, make the public URL configurable, and put storage behind an abstraction.
- **Status:** 🟡 Partly fixed 2026-12-04: server-side names and a MIME allow-list (JPEG/PNG/WebP/GIF), so `.html` or `.svg` avatars can no longer be stored. Open: magic-byte check, `nosniff`, configurable public URL, storage abstraction.

#### SEC-06 — Information leakage
- **Evidence:**
  - Most handlers return `details: error.message` (database internals) to clients, e.g. `auth.routes.ts:20`.
  - Voice transcripts, i.e. users' spoken financial details, are logged (`expense.routes.ts:174`).
  - `/debug/routes` is public (`app.ts:59`). It is also broken on Express 5: `app._router` is `undefined` (verified), so it always returns 500.
- **Fix:** A central error handler with error codes, no PII in logs, and no debug route.
- **Status:** 🟡 Partly fixed 2026-12-04: voice transcripts are no longer logged, and the voice and optimizer routes no longer return Python error text to clients. Open: `details: error.message` in the other handlers; `/debug/routes`.

#### BUG-07 — Partial preference updates reset other fields
`PUT /auth/preferences` fills missing fields with defaults *before* `COALESCE` (`preferences.routes.ts:54`). So `{ "language": "de" }` resets theme, currency, and notifications. This is latent today because the web client always sends the full object.

#### BUG-08 — `/ai/insights` returns 500 for an expense without a description
`e.description.toLowerCase()` (`ai.routes.ts:139`) throws, because `description` is nullable in the schema.

#### BUG-09 — Time zones and month boundaries
- Expense dates are `TIMESTAMP` without a time zone, while loans use `TIMESTAMPTZ`.
- Months are bucketed with server-local `new Date()`.
- Parsed dates use `toISOString().split('T')[0]` (UTC), which is off by one day for UTC+3 users after midnight.
- The optimizer's last-month range mixes local boundaries with UTC ISO strings.

#### BUG-10 — Period bugs in the Dashboard and Budget pages
- The Dashboard category chart aggregates **all-time** expenses (`Dashboard.tsx:74`), while every other card follows the month selector.
- The Budget month chevrons do nothing (`Budget.tsx:178`), and the years are hardcoded to 2024–2027 (`:197`).
- Budgets aren't period-scoped, so past months show today's limits.

#### BUG-11 — Silent save failures
`fetch` only rejects on network errors, and the Budget saves never check `res.ok`. A 500 therefore shows as success, and the optimistic update is never rolled back. Some toasts are hardcoded English, and one uses the wrong message key (`settings.toasts.preferencesSavedDesc` after saving budgets).

#### ML-03 — Rules presented as "AI"; non-determinism; duplicated defaults
- Insights are rule-based heuristics labelled as AI. They are shuffled with `sort(() => 0.5 - Math.random())` (`ai.routes.ts:181`), which is biased and untestable.
- There are three different hardcoded default-allocation tables: `budget.routes.ts:139`, `ai.routes.ts:209`, and `Dashboard.tsx:38`.
- The optimizer always scales predictions up or down to exactly the income ceiling (`budget.routes.ts:122`). A user who spends 10% of their income gets budgets totalling 100%. That is a product decision (zero-based budgeting) that should be explicit and explained to the user.

#### ML-04 — The classifier and OCR are unevaluated
- The EN/TR/DE keyword classifier has no labeled test set.
- Overlapping keywords resolve by object order: "subway" is in both food and transport, "train ticket" in both transport and travel.
- "rent" maps to utilities.
- Turkish `İ` lowercases incorrectly without locale-aware handling.
- A regex is compiled per keyword on every call.

#### ARCH-01 — No layering
Route handlers mix HTTP, validation, SQL, business rules, and process spawning. Some routes are in the wrong module: `/categories` is in `auth.routes.ts:15`, `DELETE /expenses/all` is in `account.routes.ts`, and `/expenses/forecast` is in `ai.routes.ts:396`.

#### ✅ ARCH-02 — Schema managed by startup DDL
- Idempotent `CREATE`/`ALTER` statements run at boot with errors swallowed, and the server starts even if DB init fails (`app.ts:43`).
- `Expense.categoryId` and `Budget.categoryId` have no FK to `Category`.
- `Expense.amount` is nullable, `Budget.id` has no default, and timestamp types are mixed.
- **Status:** ✅ Fixed 2026-12-06 (branch `feat/p0.5-migrations-seed`, ADR-0002): no DDL at startup; versioned migrations; foreign keys from `Expense`/`Budget` to `Category`; `NOT NULL` and `CHECK` constraints matching the web client's rules; UUID defaults; event timestamps are `TIMESTAMPTZ`. The one remaining `TIMESTAMP`, `Expense.date`, is a calendar-date question and moves with BUG-09.

#### ARCH-03 — No validation or error-handling layer
The API has no request schema validation, so malformed bodies become 500s. There is no central error middleware and no JSON 404.

#### ARCH-04 — A Python process per request
Every optimize or voice call spawns Python and re-imports pandas and scikit-learn. Whisper reloads its model each time, costing seconds per request. There is no concurrency limit, and the predict call has no timeout.
**Status:** 🟡 2026-12-04: both calls go through `runPythonScript()`, and the predict call now times out after 30 s. Everything else is open (ADR-0003).

#### ARCH-05 — A background job inside the web process
The `setInterval` purge (`account.routes.ts:74`) would run in every replica, with no locking.

#### ARCH-06 — A fragmented frontend data layer
- 40 raw `fetch()` calls across 23 files, using three patterns: React Query hooks, contexts with manual state, and a local `apiFetch` in Settings.
- DOM hacks such as `document.getElementById('ai-optimize-trigger')?.click()` (`Budget.tsx:218`).
- `budgetVersion` counters instead of query invalidation.

#### ARCH-07 — Domain logic in mock files; dead code; three sources of truth
- `calculateDebts` and `getUserBalance` live in `src/data/groupsData.ts` next to mock data.
- `src/data/mockData.ts` is unused and doesn't compile.
- Category metadata exists in three places: the DB seed, `src/data/budgetData.ts`, and backend constants.
- **Status:** 🟡 2026-12-04: `mockData.ts` and the unused mocks are deleted. Open: move the debt logic out of `src/data/`; one source for category metadata (`mockBudgetCategories` is really the default category list).

#### ARCH-08 — Loose TypeScript on the web; god components
- The web config has `strict: false` and `noImplicitAny: false`. Full strict mode surfaces only 8 errors, so it is cheap to enable.
- ESLint reports 85 `no-explicit-any`.
- `Settings.tsx` is 991 lines, with `any`-typed sub-components (`:189`).

#### ARCH-09 — N+1 and unbounded queries
`GET /expenses` runs one `COUNT` per group expense, and `GET /groups` runs two queries per group. There is no pagination, and insights and predictions load the full expense history into memory.

#### ARCH-10 — No observability
Logging is `console.log` only, with no request IDs or structured logs. There is no readiness probe and no error tracking.

#### ARCH-11 — i18n gaps
- The API returns English-only insight, suggestion, and error strings.
- More than a dozen toast strings are hardcoded in English.
- `de.json` is missing `ai.recs.{food,shopping,transport,entertainment}Tip`.
- The chart labels in `AIPredictiveChart.tsx` are English.

#### ARCH-12 — Dead or half-wired features
- Notification toggles are stored, but nothing reads them.
- `vite-plugin-pwa` is installed but not configured (`dev-dist/` is empty).
- The theme preference stored in the database only applies after the Settings page has mounted, because the setter is registered there.

#### ARCH-13 — No tests, no CI
There are zero automated tests in any language, no pipeline, and no pre-commit checks.
**Status:** 🟡 2026-12-04: Vitest in the API with 11 tests (ADR-0008). Open: route and integration tests, web tests, pytest, CI.

### 🔵 Low

- **HYG-01 — Line endings.** 118 files were CRLF in the working tree vs LF in the index, from the Windows → WSL move. ✅ Fixed 2026-12-04 by `.gitattributes`, without rewriting any file. Optionally rewrite them as LF on disk (command in `PROGRESS.md`).
- **HYG-02 — Package metadata.**
  - The web package is still named `vite_react_shadcn_ts`, and its `clean` script points at a non-existent `aura-finance-backend/dist`.
  - `@prisma/client` and `@types/express` are web dependencies (unused or misplaced), and `@types/multer` is an API runtime dependency.
  - `uuid` can be replaced by the built-in `crypto.randomUUID()`.
- **HYG-03 — `.gitignore`.** `docs` was ignored entirely; ✅ narrowed to `docs/thesis/` on 2026-12-04. `.pdf` and `.txt` only match files literally named `.pdf` or `.txt` (probably meant `*.pdf`, `*.txt`).
- **HYG-04 — Public IP in a comment.** `src/lib/api.ts:10`, in history since `962b8e6`. Replace it with a placeholder (`192.168.x.x`); a history rewrite isn't needed.
- **HYG-05 — `index.html`.**
  - The favicon path `./public/ai-finance-icon.png` breaks in production builds, because Vite serves `public/` at `/`. It is also declared as `image/jpg` and is 403 KB.
  - The `<title>` says "Finance" while the brand is "Aura Finance", the description says "thesis project", and there is no `og:image`.
- **HYG-06 — Stale branches.** `AI-Optimization`, `mechatronic`, and `refactor/backend` are fully merged. `phone` (2 commits) and two `copilot/*` branches are unmerged and months old.
- **HYG-07 — Missing project files.** No `LICENSE` (though the README says MIT), CONTRIBUTING, Prettier config, or `engines`. ✅ `.nvmrc`, `.editorconfig`, and `.gitattributes` added 2026-12-04.
- **HYG-08 — Stale docs in code.** `predict_v2.py`'s usage line lists the arguments in a different order from the parser; the "55 rows" comment is wrong (see ML-01).
- **HYG-09 — Tooling config.** The root ESLint config lints `Backend/` with browser globals. The options in the root `tsconfig.json` don't apply to the referenced projects, which is misleading.

## 5. Security checklist (target state for Phase 1)
- [x] No shell invocation with user-influenced strings (SEC-01, 2026-12-04)
- [ ] An authorization check on every object access (user-owned and group-scoped)
- [ ] Input validation on every route; one error envelope that never exposes internals
- [ ] Rate limiting and backoff on auth; a password policy
- [ ] Short-lived access tokens; refresh rotation; revocation on logout and password change
- [ ] A CORS allow-list; security headers; body size limits
- [ ] Upload type verified by content; server-side names; `nosniff`
- [ ] No secrets or PII in logs; no debug endpoints in production
- [ ] `npm audit` and `pip-audit` clean of high/critical; Dependabot enabled

## 6. Reproduce the health checks
```bash
npm ci && (cd Backend && npm ci)                              # sequential, not in parallel
npx tsc --noEmit -p tsconfig.app.json                         # web typecheck
(cd Backend && npx tsc --noEmit)                              # API typecheck
npx eslint .                                                  # lint (also covers Backend/)
npm run build                                                 # web production build
npm audit --omit=dev; (cd Backend && npm audit --omit=dev)    # dependency vulnerabilities
git ls-files --eol | awk '{print $1, $2}' | sort | uniq -c    # line endings (index vs working tree)
```
