---
paths:
  - "components/demo/**"
  - "components/shell/app-shell.tsx"
  - "components/shared/media-gallery.tsx"
  - "app/layout.tsx"
  - "app/api/**"
  - "worker/domain/api/**"
  - "lib/demo/**"
  - "lib/media-url.ts"
  - "lib/server/api-proxy.ts"
  - "lib/server/session-user.ts"
  - "site/auth.ts"
  - "site/worker.ts"
  - "site/demo-page-cache.ts"
  - "site/rate-limit.ts"
  - "tests/demo-*.test.ts"
  - "tests/worker-adapter.test.ts"
  - "tests/browser/**"
---

## Demo mode (visitor, interactive, saved in the browser)

"Try Demo" on `/auth/login` (pt-BR: "Explorar modo demo") posts to `POST /auth/demo` (same origin only; GET gets 405). It sets the normal session cookie, signed with the same key, holding `role: "demo"` for 2 hours, and redirects to `/`. "Exit demo" in the banner and "Sign out" both use `POST /auth/logout`. A demo visitor who opens `/auth/login` sees the page (only owner sessions skip it), so they can still sign in with Google. The login page sends `Referrer-Policy: same-origin`: with `no-referrer`, Chrome posts the form with `Origin: null`, and `sameOrigin()` (correctly) refuses it with 403.

- **Local workspace (`lib/demo/workspace*.ts`).** One pure in-memory implementation of the API over a `DemoState` (`lib/demo/state.ts`: entities, questions with options and audits, attempts, mock exams, review marks, media rows, imports, candidates, id sequences). `workspace.ts` routes and serves the reads, `workspace-writes.ts` the writes (questions with regrade/annulment and deletion impact, bulk, attempts, review, mock exams, the 8 settings kinds, passages, media, classification, maintenance), `workspace-imports.ts` the import staging (parse, review, create-and-link, confirm), `workspace-core.ts` shared helpers. They reuse the pure `lib/*` logic (`classifyAttempt`, `calculateMetrics`, validators, `parseImportText`, `balancedCounts`…) and mirror the JSON contracts and Portuguese messages of `worker/domain/api/**`, so `localizePayload` translates them. If a real endpoint changes its contract, mirror the change here.
- **Browser storage (`lib/demo/storage.ts`, `lib/demo/client.ts`).** IndexedDB `banco-demo-workspace` (store `state` key `workspace`, store `blobs` keyed by media id for uploaded images), with a memory fallback when IndexedDB is missing or fails. localStorage was rejected: ~5 MB, strings only, synchronous. `createDemoClient` seeds from the dataset on the first visit (or when the saved `version` differs from `DEMO_STATE_VERSION`), reloads the state on each request (so other tabs' changes are seen), serializes requests per tab and saves only when a route reports `changed`. Each browser profile has its own workspace. `<img>` does not go through `fetch`, so `MediaGallery` uses `lib/media-url.ts`: in the demo it shows a `blob:` URL read from the workspace (empty during SSR, so the server is never asked for a local-only image).
- **Server fallback (`lib/demo/handler.ts`).** Only reached when the interceptor is not active (JS not loaded, direct requests). Reads are answered from a freshly seeded state; `POST /api/attempts` is graded and returned with `persisted: false`; every other write and `?impact=1` returns 403 `{ error, code: "DEMO_READ_ONLY" }` in the active locale ("Demo changes are saved only in your browser. Reload the page and try again.").
- **`lib/demo/dataset.ts` and `lib/demo/dataset-pt-br.ts`**: 15 original questions in English (101 to 115) and the same 15 in Portuguese (201 to 215) on Algorithms, Calculus, Discrete Mathematics and Physics, each language with 2 passages and its own fictional institutions, plus an attempt history and 1 finished mock exam scored by `calculateMetrics`. Timestamps are relative to "now". `tests/demo-mode.test.ts` recomputes every English answer key (Dijkstra vs. Bellman–Ford, brute-force counts, numeric calculus, the physics numbers) and fails on Portuguese text there; `tests/demo-pt-br.test.ts` requires each Portuguese question to have the same key, numbers and symbols. Update both languages and the tests together.
- **Demo languages:** `buildDemoDataset(nowMs, locale)` puts the history and the mock exam on the questions of the interface language of the first visit; **Reset demo** rebuilds them in the current one. Subjects, topics, subtopics and difficulties are shared by both languages and named by `localizeNames` (`DEMO_NAMES_PT_BR`) until the visitor renames them; a name created or changed by the visitor is never translated. The server fallback follows the request's locale. `tests/demo-bilingual.test.ts` fails on interface or catalog text in the other language.
- **`lib/demo/media.ts`**: 4 SVG figures in each language, drawn by the same code (graph, incline, RC circuit, function plot), each on its own light "paper" background, served by `GET /api/media/:id` with `nosniff` and a sandboxing CSP. The figures use the same numbers as the statements; the tests check the labels.
- **Banner.** `app/layout.tsx` reads the role (`isDemoSession()`) during SSR and passes `demoMode` to `AppShell`, which shows `.shell-demo-banner` (`shell.demoBanner`: changes are saved only in this browser), **Reset demo** (`DemoResetButton`: confirmation dialog, then clears IndexedDB, reseeds and reloads) and **Exit demo**. Tests: `tests/demo-mode.test.ts` (dataset, server layer, banner) and `tests/demo-workspace.test.ts` (local CRUD, practice metrics, mock exams, media, import, persistence on reopen, isolation, reset, interceptor scope).
