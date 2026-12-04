# 0008 — Test runner: Vitest

- **Status:** Accepted
- **Date:** 2026-12-04
- **Related:** ARCH-13 (no tests), SEC-01 (first regression tests)

## Context
The repository had no automated tests (ARCH-13). The first fix that needed a regression test was SEC-01, in the API: TypeScript compiled to CommonJS (`"type": "commonjs"`, `moduleResolution: node`) on Node 22. The web app is built with Vite and will need tests for its domain logic too. We want one runner for both apps, TypeScript without a separate compile step, and the familiar `describe` / `it` / `expect` style.

## Options considered
1. **Vitest**: runs TypeScript directly; Jest-style API; shares Vite's transform pipeline with the web app; fast watch mode. Cons: ESM-first tooling inside a CommonJS package. That works here: Vitest injects `__dirname` and the other CommonJS globals by default, and the config file is `.mts` so it always loads as ESM.
2. **Jest + ts-jest**: the most widely known. Cons: needs a TypeScript transform and its own config per app; a different toolchain from the Vite-based web app.
3. **`node:test`**: no dependency. Cons: Node strips types following its own module rules, so our `import` syntax in a CommonJS package would need a loader or an ESM migration first; basic mocking and reporting; the web app would still need a second runner for DOM tests.

## Decision
Use Vitest (5.x) for the API now, and for the web app when its tests start. Tests live next to the code as `*.test.ts`. `tsconfig.json` type-checks them; `tsconfig.build.json` keeps them out of `dist/`.

## Consequences
- `cd Backend && npm test` runs the suite; `npm run typecheck` covers source and tests.
- Vitest 5 requires Node `^22.12`, `^24` or `>=26`; `.nvmrc` pins 22.
- Route-level tests need an HTTP client: supertest, or Node's built-in `fetch` against a server on an ephemeral port, as `src/middleware/upload.test.ts` does. Decide when Phase 1's route tests start.
- Vitest is a dev dependency only: the API's `npm audit --omit=dev` result is unchanged.
