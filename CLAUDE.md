# CLAUDE.md — Aura Finance

AI-assisted personal & shared finance tracker: React SPA + Express API + PostgreSQL + Python ML.
Originally a thesis project; now being rebuilt into a **senior-level, standalone portfolio project**.

## Start every session by reading
1. `PROGRESS.md` — current phase, checklist, last session's notes, next steps
2. `docs/ROADMAP.md` — target architecture and phase plan
3. `docs/AUDIT.md` — baseline findings; IDs like `SEC-01`, `BUG-03` are referenced everywhere

End every session by updating `PROGRESS.md` (tick tasks, add a session-log entry, set "next").
Mark resolved findings ✅ in `docs/AUDIT.md` with the commit/PR — never delete them.

## Layout (current — the target monorepo layout is in docs/ROADMAP.md)
- `src/` — React 18 SPA (Vite, TS, Tailwind). `src/components/ui/` is generated shadcn/ui — don't hand-edit.
- `Backend/src/` — Express 5 API (TS, raw `pg`). `routes/` currently mix HTTP + SQL + logic (to be layered).
- `AI/` — Python: `predict_v2.py` (GBM inference), `transcribe.py` (Whisper), `train_model_v2.py`, `generate_training_data.py`.
- `docs/` — engineering docs + ADRs (`docs/adr/`). `docs/thesis/` is git-ignored for private thesis files.

## Commands
| Task | Command |
|---|---|
| Install (run sequentially, not in parallel) | `npm ci` then `cd Backend && npm ci` |
| Web dev server → http://localhost:8080 | `npm run dev` |
| Web typecheck / lint / build | `npx tsc --noEmit -p tsconfig.app.json` · `npm run lint` · `npm run build` |
| API dev server → port 5001 | `cd Backend && npm run dev` |
| API typecheck / tests / build | `cd Backend && npm run typecheck` · `npm test` (Vitest; `npm run test:watch`) · `npm run build` |
| Retrain model | `cd AI && python3 generate_training_data.py && python3 train_model_v2.py` |

## Environment (WSL2 / Linux)
- Node 22 (`.nvmrc`). `uuid@13` is ESM-only — older Node versions can't `require()` it.
- Python is `python3`; there is **no** `python` binary on this machine. The API runs scripts with `PYTHON_BIN` (default `python3`).
- No local PostgreSQL — run it in Docker. The API needs `Backend/.env` (`DATABASE_URL`, `JWT_SECRET`, `PORT`; optional `PYTHON_BIN`).
- The filesystem is case-sensitive: import paths must match file names exactly.
- Line endings are LF, enforced by `.gitattributes`.

## Known blockers (until Phase 0 is done — see PROGRESS.md)
- A fresh DB can't bootstrap: no `CREATE TABLE "User"` anywhere (RUN-01).
- The Python packages aren't pinned or installed (RUN-03): the budget optimizer and voice input fail until P0.4.

## Engineering rules
- **No shell strings.** Never `exec()` with interpolated input. Run Python only through `runPythonScript()` (`Backend/src/lib/python.ts`), or `execFile`/`spawn` with an argument array (or the ML HTTP service once it exists).
- **Uploads** go through `createUpload()` (`Backend/src/middleware/upload.ts`): the server picks the name and the extension from a MIME allow-list. Never use the client's filename.
- **SQL** is always parameterized. Transactions use one client: `pool.connect()` → `BEGIN` … `COMMIT`/`ROLLBACK` → `release()` in `finally`. Never `pool.query('BEGIN')`.
- **Authorization:** filter user-owned rows by `userId`; every group-scoped read/write verifies membership.
- **Validation** at the route boundary (zod once introduced); invalid input → 400, never 500.
- **Errors:** never send `error.message` or stacks to clients; log server-side without PII.
- **URLs:** the web app uses `API_BASE` from `src/lib/api.ts`; the API builds public URLs from config. No `localhost` literals.
- **Money:** `pg` returns NUMERIC as strings — convert deliberately and round to cents (target: integer minor units, ADR-0004).
- **Dates:** be explicit about time zones; don't bucket months with server-local `new Date()` in new code.
- **i18n:** every user-facing string goes through i18next with keys in `en`, `tr`, and `de` (keep parity).
- **Honest AI:** no hardcoded accuracy/confidence numbers. Any metric shown must be computed and documented; rule-based logic is labelled as rules, not "AI".
- **Types:** no new `any`; share types instead of re-declaring interfaces.
- **Tests:** every bug fix ships with a regression test (Vitest, next to the code as `*.test.ts`), and you check that it fails against the old code.
- **Libraries:** check current docs (Context7) before adding/upgrading a library; record significant choices as an ADR in `docs/adr/`.

## Git
- Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `test:`), matching recent history.
- One concern per branch/PR. Don't commit or push unless the owner asks.
- Never commit `.env*` (except `.env.example`), `Backend/uploads/`, or thesis files.
