# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"Banco de Questões": a personal study app for exam questions (concursos). You can solve questions, run timed simulations ("simulados"), keep an error notebook, get recommended reviews, import questions from TXT/DOCX/PDF, classify them, and see statistics. The UI is bilingual: **English (`en`) is the default**, and **Brazilian Portuguese (`pt-BR`)** can be selected. Every new user-facing string goes into both catalogs (see *Internationalization* below).

It runs on the owner's own Cloudflare account (free plan), with Google sign-in. `docs/DEVELOPMENT.md` has the setup and the architecture for people, and `docs/infrastructure.md` lists every secret, binding and resource.

## Commands

Node `>=22.19.0` (Wrangler's minimum). The package manager is pinned to **pnpm 11.25.0** with `pnpm-lock.yaml`; don't create a `package-lock.json`.

```sh
npx --yes pnpm@11.25.0 install --frozen-lockfile
npm run dev            # vinext dev server with HMR, port 5173 (portable profile)
npm run build          # Site build -> dist/client + dist/server (dist/server/wrangler.json)
node worker/build.mjs  # API Worker build -> worker/dist/index.js
npm run lint
npm run typecheck      # tsc --noEmit; must report 0 errors; treat any error as a regression
npm test               # = test:site: every tests/*.test.ts except worker-integration
npm run test:worker    # builds the API Worker and runs it in Miniflare with throwaway D1/R2
npm run test:browser   # builds the Site and runs tests/browser/ in headless Chromium, in the demo only
npm run knip           # unused files and dependencies; anything it lists is a new error
npm run db:generate    # drizzle-kit migration after editing db/schema.ts
```

Tests use the built-in `node:test` with `--experimental-strip-types`, with no Jest or Vitest; only the browser tests use Playwright. To run one file:

```sh
node --experimental-strip-types --test tests/site-auth.test.ts
node --experimental-strip-types --test --test-name-pattern="Auth: gate" tests/site-auth.test.ts
```

Because types are stripped rather than compiled, test files import relative paths with explicit `.ts` extensions.

**The suite is green on Windows too** (`npm test`: every test passes). Keep it that way: compare paths after normalizing `\` to `/` (as the `tests/persistence.test.ts` loader does), and give Recharts a synthetic container size in JSDOM (`clientWidth`/`clientHeight` in `tests/helpers/statistics-dom.ts`), since JSDOM has no layout. The old snapshot assertions that ran `git show <commit>` or compared source hashes against checkpoints missing from this exported history were retired; don't reintroduce them. Compare failing test names against a run without your change before calling something a regression. On this machine, run heavy commands (the suite with `--test-concurrency=1`, lint, `tsc`, builds, Playwright) one at a time.

## Local full-stack environment (no production)

The Site on `localhost:5173` talks to a local API Worker on `127.0.0.1:8787` (Miniflare-simulated D1/R2). Locally the proxy uses `BANCO_QUESTOES_API_URL` over HTTP instead of the Service Binding; `lib/server/api-proxy.ts` accepts that URL only for a loopback target **and** a loopback incoming request. Run commands from the repo root; with PowerShell, avoid piping wrangler into `Select-Object -First N`, because it kills the command mid-run.

**One-time setup** (already done on this machine; repeat on a fresh checkout or after deleting `.wrangler/worker-state`):

1. Create the ignored `.dev.vars` (Site, see `frontend.dev.vars.example`) and `worker/.dev.vars` (`API_SHARED_SECRET`, same value as `BANCO_QUESTOES_API_SECRET`). Generate the secrets locally and never print them.
2. Build the API Worker and apply the migrations to the **local** D1. `worker/wrangler.jsonc` sets `migrations_dir: "../drizzle"`, so Wrangler tracks what has already been applied:

```sh
node worker/build.mjs
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 migrations apply DB --local --config worker/wrangler.jsonc --persist-to .wrangler/worker-state
```

The local D1 should end with 20 tables (19 app tables + `d1_migrations`).

**Every day**, in two terminals:

```sh
# Terminal 1: API Worker (rebuild first whenever worker/, lib/ or db/ changed)
node worker/build.mjs
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js dev --config worker/wrangler.jsonc --local --persist-to .wrangler/worker-state --ip 127.0.0.1 --port 8787 --inspector-port 0

# Terminal 2: Site
npm run dev
```

**Sign in locally** (Playwright included): open `http://localhost:5173/auth/dev-login?return_to=/`, or click "Entrar com conta local de teste" on `/auth/login`. That route exists only over `http` on loopback with `LOCAL_MOCK_AUTH="1"` in `.dev.vars`; anywhere else it returns 404. The session identity is `local@localhost`. To sign out, use the "Sair" button (POST `/auth/logout`).

**Quick checks:** the API banner lists `env.DB (banco-questoes-db-v2)` and `env.MEDIA (banco-questoes-midia-v2)` in mode `local`. `curl http://127.0.0.1:8787/v1/meta` returns 401. Without a session, `/` redirects (302) to `/auth/login` and `/api/*` returns 401. `/auth/google/start` returns 503 locally until Google credentials are set in `.dev.vars`; that is the expected fail-closed behaviour.

## Architecture

```
Browser → Site Worker "banco-questoes" (wrangler.jsonc; entry site/worker.ts)
            ├─ /auth/*  Google OAuth + session cookie (site/auth.ts)
            └─ gate → vinext (app/ pages, app/api/* proxies)
                 → Service Binding API → Worker "banco-questoes-api-v2" (worker/, /v1/*, Bearer)
                      → D1 DB + R2 MEDIA
```

- **Auth gate (`site/worker.ts` + `site/auth.ts`).** The gate wraps `vinext/server/fetch-handler` and runs for every request that reaches the Worker (static assets are served earlier by Workers Assets). It handles `/auth/login`, `/auth/google/start`, `/auth/google/callback`, `/auth/logout`, `/auth/demo` and `/auth/dev-login`. Before the session check, GET/HEAD requests to a legacy Portuguese page route get a 308 to the English one (see *Page routes* below). Every other request needs a valid session, otherwise pages redirect to `/auth/login?return_to=…` and API or non-GET requests get 401. The gate removes any client-sent `x-banco-user-*` or `oai-authenticated-*` header, then sets `x-banco-user-email` and `x-banco-user-role` (`owner` or `demo`) from the verified session, which `getSessionUser()` (`lib/server/session-user.ts`) reads; anything but an explicit `owner` is treated as demo. `site/auth.ts` is pure Web Crypto with injectable `fetch` and `now`, and is tested in `tests/site-auth.test.ts`.
- **Google OAuth.** Authorization Code + PKCE (S256) with a signed `state` cookie (`__Host-banco_oauth`, 10 minutes). The code is exchanged server-side. The id_token claims must have Google's `iss`, `aud = GOOGLE_CLIENT_ID`, a valid `exp`, `email_verified === true`, and an e-mail equal to `ALLOWED_GOOGLE_EMAIL` (case-insensitive). The callback is `<origin>/auth/google/callback`.
- **Session.** `__Host-banco_session` (`HttpOnly; Secure; SameSite=Lax`, 30 days) holds an HMAC-SHA256-signed payload; nothing is stored server-side. Over local http the cookie is named `banco_session`, without `Secure`. Rotating `SESSION_SECRET` revokes every session. Changing `ALLOWED_GOOGLE_EMAIL` revokes the old e-mail's sessions, because the e-mail is re-checked on each request. The payload carries `role`: owner tokens say `owner` (older tokens without a role are owner tokens), demo tokens say `demo` with the fixed identity `demo@demo.invalid` and at most 2 hours of life (see *Demo mode*). `auth_time` records the sign-in (see *Security rules*).
- **`app/api/**/route.ts` are thin proxies.** Every one calls `proxyDomainRequest` (`lib/server/api-proxy.ts`), which requires `getSessionUser()`, rewrites `/api/x` to `/v1/x`, adds `Authorization: Bearer BANCO_QUESTOES_API_SECRET`, and calls `env.API.fetch` (production) or the loopback URL (local). Business logic does not go here.
- **The real domain logic is in `worker/domain/api/**/route.ts`.** These are Next-style handlers taking `NextRequest`, running raw SQL through `getD1()` (`db/index.ts`) and using helpers in `lib/server/*`. `worker/index.ts` checks the timing-safe Bearer token, then dispatches through an explicit **regex route allowlist**. A new endpoint needs a handler in `worker/domain/api/...`, an entry in that table, **and** a proxy file in `app/api/...`.
- **`worker/build.mjs`** bundles with Vite and aliases `next/server` to `worker/shims/next-server.ts`, `@/lib/server/session-user` to `worker/shims/auth.ts` (always "authenticated": the Site gate already checked the session), and `@/lib/server/r2-media` to `worker/r2-native.ts`. Never import those shims into the Site bundle.
- **Deploy order:** deploy the API Worker before a Site version that depends on it. The Site's Service Binding only resolves once `banco-questoes-api-v2` exists. The D1 Free plan allows 50 queries per invocation, which is why bulk endpoints cap batch sizes (for example, 2 import candidates per confirm request, and 40 questions per staging request, each document written in one `db.batch()`, which D1 counts as one query) and the UI splits larger selections (`lib/import-batch.ts`).
- **Data:** the schema is in `db/schema.ts` (Drizzle) and the migrations in `drizzle/` (order in `meta/_journal.json`; applied with `wrangler d1 migrations apply`). Nothing is seeded: a fresh database has no disciplines, and the user creates them (form "Criar disciplina" or Configurações); `db/defaults.ts` only normalizes legacy names. Media binaries live in R2, with their metadata in D1.
- **Never apply a migration that rebuilds a parent table.** To change a column, drizzle-kit may create a new table, copy the rows and drop the old one after `PRAGMA foreign_keys=OFF`. D1 ignores that PRAGMA, so the `DROP TABLE` runs `ON DELETE CASCADE` and deletes the child rows without an error: rebuilding `questions` deletes its options, attempts and review marks. Read the generated SQL. If it has a `DROP TABLE`, stop and follow `../BANCO-D1.md`.
- **Frontend:** `app/*/page.tsx` pages are thin and render feature components from `components/<feature>/`, one folder per page named after its route (`practice/`, `mock-exams/`, `notebook/`, `review/`, `bank/`, `import/`, `questions/`, `classify/`, `history/`, `analytics/`, `settings/`, `dashboard/`), with the feature's `.css` next to its component. Cross-feature pieces live in `components/shell/` (app shell, navigation, page heading, toggles), `components/providers/` (i18n and theme), `components/demo/` (demo runtime and context) and `components/shared/` (filters, selects, media, `StudyText`, reading settings, delete dialog). `components/ui/` holds the shadcn primitives in use; add new ones with the shadcn CLI. Pure logic lives in `lib/*.ts` and shared types in `lib/types.ts`. Navigation is defined in `components/shell/app-navigation.ts`, and the "Sair" form lives in the sidebar footer of `components/shell/app-shell.tsx`. The design system is described in *Visual system* below.

## Security rules

`docs/infrastructure.md` (*Security*) has the details, secret rotation and D1 restore.

- **Headers:** `site/security-headers.ts` covers every Worker answer and `public/_headers` the static files. The CSP uses a nonce per response: vinext reads it from the request header `content-security-policy` and `app/layout.tsx` from `x-nonce`. Never add `'unsafe-inline'` to `script-src`; a new external origin needs its own directive.
- **Origin:** the gate refuses with 403 any POST, PUT, PATCH or DELETE to `/api/*` or `/auth/*` from another origin, before reading the session. Scripts and tests must send `Origin`.
- **Pages are read-only:** after the session check, any method other than GET or HEAD outside `/api/` gets 405 with `Allow: GET, HEAD`, owner and demo alike, so the app never receives it. The app has no Server Actions; every write goes through an `/api/*` route.
- **Limits (`site/rate-limit.ts`, `ratelimits` in `wrangler.jsonc`):** 10/min per IP on each Google route, 5/min per IP on `/auth/demo`, 120/min per session on API writes. 429 with `Retry-After`; client loops that send many writes must wait for it, as `runImportBatches` does.
- **Recent sign-in:** requests that erase data need a sign-in from the last 15 minutes, or the proxy answers 401 `REAUTH_REQUIRED`. DELETE is always covered; a new POST or PATCH that erases data goes in `lib/server/recent-login.ts`, and its component calls `apiFetch` (`lib/api-fetch.ts`) so `ReauthDialog` opens. The demo is not affected.
- **Uploads:** `validateImage` checks type and size, refuses images over 8,000 px or 40 megapixels and returns the bytes without metadata; store only those. Media is served as an attachment with a `sandbox` CSP, so images are enlarged in a dialog, never in a new tab.
- **Privacy:** `/privacy` (`site/privacy.ts`, texts in `lib/i18n/privacy.ts`) is the only page the gate answers without a session, for GET and HEAD. A new kind of personal data, cookie or processor goes in `docs/privacy.md` and in that page, with the new date.
- **Logs:** `lib/request-log.ts` writes one line per request with the route without identifiers. Never log an IP, e-mail, query string or user content, and keep `invocation_logs` off.
- **Incidents and backup:** `docs/INCIDENT.md`; `node scripts/backup.mjs --remote` reads production, so it needs confirmation.
- **Sign-in history:** `site/access-log.ts` records each Google sign-in through the Service Binding (date, country, browser; never the IP) and keeps 12 months. `app/api/access-log` exports only GET.

## Performance

`docs/performance.md` has the measurements and how to repeat them.

- **Query budget:** `tests/query-budget.test.ts` runs each main route on two bank sizes (`tests/helpers/api-routes.ts`, `tests/helpers/study-data.ts`) and fails on N+1, on more queries than the route's budget and on `SELECT *`. A new route goes in `ROUTES` (`tests/load/measure-api.ts`). D1 accepts at most 5 terms in a compound SELECT and 100 parameters; `node:sqlite` does not enforce the first, so cover such queries in `tests/worker-integration.test.ts`.
- **Demo page cache (`site/demo-page-cache.ts`):** the HTML of the demo pages is rendered once per isolate and language, from a rebuilt request without anything of the visitor, and only the nonce changes. Never let an owner session reach it. If a page starts to depend on something else in the request, add it to the key or leave the page out.
- **Client requests:** typed filters wait 300 ms and cancel the previous request; choices load at once. Lists already in the browser use `useListPage` and `ListPager` (`components/shared/list-pager.tsx`). Only predictable changes are optimistic, and they go back when the server refuses (`tests/client-requests.test.ts`). Recharts, pdf.js and mammoth load with `import()`.
- **Empty bank:** a page with nothing to list uses `useEmptyBank` and `EmptyBank` (`components/shared/empty-bank.tsx`) to tell a bank without questions, which leads to import or create, from one without answers (`tests/empty-bank.test.ts`).
- **Motion:** frequent actions (tabs, sidebar, menus, dialogs) have no animation. Skeletons have the final size, appear only after 300 ms and replace only what depends on the data: fixed titles, texts and controls are drawn at once (`settings-panel.tsx`).

## Visual system ("Paper, Carbon & Slate")

- **Tokens** live in `app/globals.css` (`:root` and `.dark`, lowercase 6-digit hex, parsed by `tests/helpers/design-theme.ts`). Light: paper background `#f7f6f2`, white cards, text `#191a18`/`#5c5c56`. Dark: `#111211`/`#181a18`, text `#f0efea`/`#a0a098`. Semantics are desaturated inks (`--success`, `--warning`, `--error` with `-bg`/`-border`).
- **Roles are separate:** `--primary` (carbon `#1c1e1c`, light `#ecebe4` in dark) is only for actions. `--link` (slate `#2b455c` / `#88a8c4`) is for links, focus (`--ring`), the active sidebar item (`--sidebar-primary`) and chart series 2. Selection uses neutral surfaces with a full border; no one-sided accent bars. `--input` is the ≥3:1 control border; `--border` is decorative only.
- **Contrast is enforced by tests:** `tests/design-system.test.ts`, `design-contrast.test.ts` and the `*-design.test.ts` contrast cases require ≥4.5:1 for text/state pairs and ≥3:1 for controls, focus and semantic borders, in both themes. Change a token only together with those tests.
- **Typography is self-hosted** (no font CDN): Adobe Source Serif 4 (headings, statements, passages; `--font-editorial`), Source Sans 3 (UI; `--font-sans`) and Source Code Pro (code; `--font-mono`), as variable latin + latin-ext + greek WOFF2 subsets in `public/fonts/` with `@font-face` in `app/globals.css` (Portuguese accents are in the latin subset; Greek letters such as μ θ π Φ Ω in the greek one; math symbols such as √ ≤ ≈ ∞ → ⊥ ∥ use the system fallback, which renders cleanly). The reading preference (`lib/reading-preferences.ts`) defaults to the serif and points at those tokens. Reading text stops at `70ch`.
- **Code in question text:** statements, passages and comments render through `components/shared/study-text.tsx` (`lib/study-text.ts`), which turns fenced (```) and blank-line-separated 4-space-indented blocks into `<pre><code>` using React text nodes only (never HTML).
- **Login and theme:** `site/auth.ts` repeats the same tokens and fonts. `ThemeProvider` mirrors the next-themes choice into a `theme` cookie so `/auth/login` opens in the app's theme; without it the login follows `prefers-color-scheme`.
- **Charts:** Recharts writes inline tick fills, so axis colours go through the `tick` prop (`var(--muted-foreground)`), not CSS. Never put a percentage `max-width` on `.recharts-wrapper`/`.recharts-surface` (it collapses the chart to 0 px). Demo figures are dimmed in dark via `img[data-figure-paper]`.

## Demo mode (visitor, interactive, saved in the browser)

"Try Demo" on `/auth/login` (pt-BR: "Explorar modo demo") posts to `POST /auth/demo` (same origin only; GET gets 405). It sets the normal session cookie, signed with the same key, holding `role: "demo"` for 2 hours, and redirects to `/`. "Exit demo" in the banner and "Sign out" both use `POST /auth/logout`. A demo visitor who opens `/auth/login` sees the page (only owner sessions skip it), so they can still sign in with Google. The login page sends `Referrer-Policy: same-origin`: with `no-referrer`, Chrome posts the form with `Origin: null`, and `sameOrigin()` (correctly) refuses it with 403.

- **Isolation (security-critical, two layers).** (1) In the browser, `components/demo/demo-runtime.tsx` patches `window.fetch` so same-origin `/api/*` is answered locally; `AppShell` renders it only inside the `demoMode` branch (from the verified SSR session), so owner sessions are never intercepted. (2) On the server, `proxyDomainRequest` (`lib/server/api-proxy.ts`) calls `handleDemoRequest` (`lib/demo/handler.ts`) for every session whose role is not exactly `owner`, **before** it reads the API secret, the Service Binding or the loopback URL. A demo request therefore never reaches the API Worker, D1 or R2, read or write. Every `app/api/**/route.ts` goes through that proxy; keep it that way for new routes. `tests/worker-adapter.test.ts` asserts zero upstream calls for demo and unknown roles and that only the demo branch mounts the runtime.
- **Local workspace (`lib/demo/workspace*.ts`).** One pure in-memory implementation of the API over a `DemoState` (`lib/demo/state.ts`: entities, questions with options and audits, attempts, mock exams, review marks, media rows, imports, candidates, id sequences). `workspace.ts` routes and serves the reads, `workspace-writes.ts` the writes (questions with regrade/annulment and deletion impact, bulk, attempts, review, mock exams, the 8 settings kinds, passages, media, classification, maintenance), `workspace-imports.ts` the import staging (parse, review, create-and-link, confirm), `workspace-core.ts` shared helpers. They reuse the pure `lib/*` logic (`classifyAttempt`, `calculateMetrics`, validators, `parseImportText`, `balancedCounts`…) and mirror the JSON contracts and Portuguese messages of `worker/domain/api/**`, so `localizePayload` translates them. If a real endpoint changes its contract, mirror the change here.
- **Browser storage (`lib/demo/storage.ts`, `lib/demo/client.ts`).** IndexedDB `banco-demo-workspace` (store `state` key `workspace`, store `blobs` keyed by media id for uploaded images), with a memory fallback when IndexedDB is missing or fails. localStorage was rejected: ~5 MB, strings only, synchronous. `createDemoClient` seeds from the dataset on the first visit (or when the saved `version` differs from `DEMO_STATE_VERSION`), reloads the state on each request (so other tabs' changes are seen), serializes requests per tab and saves only when a route reports `changed`. Each browser profile has its own workspace. `<img>` does not go through `fetch`, so `MediaGallery` uses `lib/media-url.ts`: in the demo it shows a `blob:` URL read from the workspace (empty during SSR, so the server is never asked for a local-only image).
- **Server fallback (`lib/demo/handler.ts`).** Only reached when the interceptor is not active (JS not loaded, direct requests). Reads are answered from a freshly seeded state; `POST /api/attempts` is graded and returned with `persisted: false`; every other write and `?impact=1` returns 403 `{ error, code: "DEMO_READ_ONLY" }` in the active locale ("Demo changes are saved only in your browser. Reload the page and try again.").
- **`lib/demo/dataset.ts` and `lib/demo/dataset-pt-br.ts`**: 15 original questions in English (101 to 115) and the same 15 in Portuguese (201 to 215) on Algorithms, Calculus, Discrete Mathematics and Physics, each language with 2 passages and its own fictional institutions, plus an attempt history and 1 finished mock exam scored by `calculateMetrics`. Timestamps are relative to "now". `tests/demo-mode.test.ts` recomputes every English answer key (Dijkstra vs. Bellman–Ford, brute-force counts, numeric calculus, the physics numbers) and fails on Portuguese text there; `tests/demo-pt-br.test.ts` requires each Portuguese question to have the same key, numbers and symbols. Update both languages and the tests together.
- **Demo languages:** `buildDemoDataset(nowMs, locale)` puts the history and the mock exam on the questions of the interface language of the first visit; **Reset demo** rebuilds them in the current one. Subjects, topics, subtopics and difficulties are shared by both languages and named by `localizeNames` (`DEMO_NAMES_PT_BR`) until the visitor renames them; a name created or changed by the visitor is never translated. The server fallback follows the request's locale. `tests/demo-bilingual.test.ts` fails on interface or catalog text in the other language.
- **`lib/demo/media.ts`**: 4 SVG figures in each language, drawn by the same code (graph, incline, RC circuit, function plot), each on its own light "paper" background, served by `GET /api/media/:id` with `nosniff` and a sandboxing CSP. The figures use the same numbers as the statements; the tests check the labels.
- **Banner.** `app/layout.tsx` reads the role (`isDemoSession()`) during SSR and passes `demoMode` to `AppShell`, which shows `.shell-demo-banner` (`shell.demoBanner`: changes are saved only in this browser), **Reset demo** (`DemoResetButton`: confirmation dialog, then clears IndexedDB, reseeds and reloads) and **Exit demo**. Tests: `tests/demo-mode.test.ts` (dataset, server layer, banner) and `tests/demo-workspace.test.ts` (local CRUD, practice metrics, mock exams, media, import, persistence on reopen, isolation, reset, interceptor scope).

## Page routes

Page URLs are in English; `lib/routes.ts` holds the canonical paths (`routes`) and the legacy table. `/api/*` and `/auth/*` keep their names.

| Page | Route | Legacy (redirected) |
|---|---|---|
| Dashboard | `/` | — |
| Practice | `/practice` | `/resolver` |
| Mock exams | `/mock-exams`, `/mock-exams/history`, `/mock-exams/[id]` | `/simulados`, `/simulados/historico`, `/simulados/[id]` |
| Error notebook | `/notebook` | `/caderno` |
| Review | `/review` | `/revisao` |
| Bank | `/bank` | `/banco` |
| Import | `/import` | `/importar` |
| New / edit question | `/questions/new`, `/questions/[id]/edit` | `/nova`, `/questoes/[id]/editar` |
| Classify | `/classify` | `/classificar` |
| History | `/history` | `/historico` |
| Analytics | `/analytics` | `/estatisticas` |
| Settings | `/settings` | `/configuracoes` |

The gate (`gateRequest` in `site/auth.ts`) answers a legacy GET/HEAD with a 308 to the canonical path, keeping the query string, before checking the session. `safeReturnTo` maps legacy paths too, so old `/auth/login?return_to=/resolver` links land on `/practice`. A new page needs its folder under `app/`, an entry in `routes` and, if it goes in the sidebar, in `components/shell/app-navigation.ts`. Tested in `tests/legacy-routes.test.ts`.

## Question language

- **Field:** `questions.language` and `import_candidates.language`, required, default `pt-BR`. The values are `QUESTION_LANGUAGES` (`lib/canonical-values.ts`); a third language needs a value there and a label. The API answers 400 to any other value, and the import turns an unknown `IDIOMA:` into a warning.
- **Filter:** the `languages` parameter (values separated by commas) works in questions, mock exams, `/api/review` and history, always inside the query, before any limit. `/api/meta` returns `languages`, the ones that exist in the bank. In the interface it is `useQuestionLanguageFilter` and `QuestionLanguageFilter` (`components/shared/question-language.tsx`): shown only when the bank has more than one language, starting in the interface language and following it until the person chooses, never saved in the browser. A session opened with `/practice?ids=...` ignores it. Dashboard and Analytics add up all languages.
- **Mock exams:** `POST /api/simulations` with `checkOnly: true` answers the availability and saves nothing; the builder uses it to refresh the notice of missing questions when the language changes.
- **Display:** `QuestionLanguageMark` (`PT`/`EN`) appears only with more than one language. Statement, options, passage and comment carry the question's `lang`, so a new place that shows them must set it too.

## Internationalization

- **Catalogs:** `lib/i18n/sections/*.ts` each export `en` and `ptBR: Widen<typeof en>`, so TypeScript requires pt-BR to have exactly the same keys as English. `lib/i18n/en.ts` and `pt-BR.ts` only combine the sections. Components read text through `useI18n()` (`components/providers/i18n-provider.tsx`): `{ locale, t, setLocale, formatDate, formatDateTime, formatNumber, formatPercent }`. Dates and numbers use `en-US` or `pt-BR`.
- **Locale choice:** the `locale` cookie (read in SSR by `lib/i18n/server-locale.ts` for `<html lang>`, metadata and the login page) and `localStorage["banco-locale"]` (synced across tabs through `StorageEvent`). Without either, the app uses English (`lib/i18n/default-locale.ts`). Users switch in Settings → Appearance or with the `EN / PT` toggle in the sidebar.
- **Canonical values never change:** statuses, confidence, results and other values stored in D1 or sent to the API stay in Portuguese (`Ativa`, `Anulada`, `Seguro`, `ACERTO`…). The lists live in `lib/canonical-values.ts` (no imports, pinned by `tests/canonical-values.test.ts`); import them instead of repeating a list. Only the label shown changes, through `enumLabel`, `topicLabel` and `difficultyLabel` (`lib/i18n/labels.ts`). User content (question text, options, passages, names) is never translated.
- **Server messages:** the Worker still writes messages in Portuguese. The proxy forwards the active locale in `x-locale`, and `worker/index.ts` runs JSON responses through `localizePayload` (`lib/i18n/server-messages.ts`), which translates known messages in message fields only. A new server message needs an entry there; `tests/i18n-server-messages.test.ts` fails otherwise. The login page and `/auth/*` use `lib/i18n/login.ts`.
- **Tests:** `createUiLoader` pins the default locale to `pt-BR`, so legacy tests keep matching Portuguese text. i18n tests pass `{ locale: "native" }` (the real English default), or mount with `locale: "en"` in the DOM helpers.

## Testing conventions

- UI tests load the real TSX components with `tests/helpers/ui-module.ts`, which transpiles them with TypeScript and resolves `@/` by hand. They render with `renderToStaticMarkup` and assert in JSDOM. No browser or bundler is involved. Fixtures live in `tests/fixtures/` (paired `*.ts` + `*-engine.json`), and DOM helpers in `tests/helpers/`.
- Browser tests (`tests/browser/*.spec.ts`, `playwright.config.ts`) open the built Site on port 4173 in headless Chromium: axe on every page and state, and the main flows with the keyboard only. They cover what JSDOM cannot see, which is focus and layout. They stay in the demo and sign in once per run (`session.setup.ts`), because of the limit of 5 demo sign-ins a minute; never loosen it for a test. The first time, download the browser with `node node_modules/@playwright/test/cli.js install --only-shell chromium`. Run one with `node node_modules/@playwright/test/cli.js test keyboard.spec.ts --grep "bank"`, after `npm run build`.
- **Keyboard focus never falls on `<body>`.** `useDialogFocus` (`components/ui/`) returns it when a dialog closes, so a dialog has no `autoFocus` field: it uses `onOpenAutoFocus`. `useFocusAfter` (`hooks/use-focus-after.ts`) moves it when an action removes the control that had it. A button whose action is running takes `busy`, not `disabled`, which would drop the focus.
- The import format is documented in `docs/import-prompt.md`. `docs/import-example.txt` is used as a regression fixture.

## Caution

**Never run anything against production without explicit confirmation from the user for that specific action, in the current conversation.** This includes:
- deploys: `wrangler deploy` for the API Worker or the Site, including anything that publishes (a `--dry-run` is fine);
- creating or deleting Cloudflare resources (`wrangler d1 create/delete`, `r2 bucket create/delete`, deleting Workers);
- migrations or SQL against a remote D1: `wrangler d1 execute` / `d1 migrations apply` / `d1 export` without `--local`, or any `--remote`;
- seeds, data imports or bulk writes or deletes against a live API;
- resets or cleanups of D1 or R2 (there is no reset script in the repo: the old one targeted the deleted database and would have wiped every user discipline in v2; write and review a new one before any reset);
- any script or ad-hoc request that calls the deployed API Worker or Site (remote QA, smoke or verification runs);
- changing secrets or vars (`wrangler secret put/delete`).

Approval for one of these actions doesn't carry over to the next one. When unsure whether a command touches production, ask first. Local work (`npm run dev`, Miniflare tests, `--local` D1 commands) needs no confirmation. The Cloudflare MCP connection is read-only by choice; keep it that way.

- `wrangler.jsonc` and `worker/wrangler.jsonc` name the real production Workers, D1 (`banco-questoes-db-v2`) and R2 (`banco-questoes-midia-v2`). They stay local only because of `--local`; never drop it or add `--remote` casually.
- Secrets go in the ignored `.dev.vars` files locally and in `wrangler secret put` in production; never in code, `wrangler.jsonc` or chat. `backups/` holds local exports of production data and is git-ignored.

## Conventions

- **Language:** English for code, comments, internal logs and errors, test names, technical docs, tool files, commits, tags, releases and the GitHub About. Interface text follows the product's locales; product content (demo data, import prompts, examples) keeps its own language.
- **README:** `README.md` (English) and `README.pt-BR.md` (Portuguese) have the same content in the same order: Try it, Features, Screenshots, How it works, Technical decisions, Quality, Development, How it was built, Credits, License. Update both in the same commit. They present the project; the setup, the architecture and the deployment are in `docs/DEVELOPMENT.md`. Besides the versions that the commands need, no version, test count or other number that ages without notice, and each measurement has its date.
- **Images:** screenshots go in `docs/screenshots/` as `<screen>-<device>-<theme>.webp` (`desktop` is 1440 px wide, `mobile` is 390 px), up to about 150 KB each, in both themes and without scrollbars. Each one also exists with `-pt` at the end (`practice-desktop-dark-pt.webp`), showing the interface and the questions in Portuguese: `README.md` uses the names without a suffix and `README.pt-BR.md` the `-pt` ones. The README picks the theme with `<picture>`. `docs/social-preview.png` (1280×640) is rendered from `scripts/social-preview.html` and uploaded by hand in the repository settings.
- **Commits and versions:** Conventional Commits (`feat:`, `fix:`, `docs:`, `style:`, `refactor:`, `perf:`, `test:`, `ci:`, `chore:`; optional scope; imperative), small and in English. The old history is not rewritten. Versions follow SemVer with `vX.Y.Z` tags, and releases are titled `vX.Y.Z · <short summary>`. The `version` in `package.json` is the same as the last tag.
- **Identity:** MIT license, Gustavo Abreu Dias. Commits use the GitHub noreply address, never a personal one. The app shows the author credit and the source link in the sidebar footer (`t.shell.credit`, `t.shell.sourceCode`; URLs in `lib/project-links.ts`).
- **Files:** LF line endings and `.editorconfig` settings; don't reformat existing files only to match them.
- **Never rename** published resources, secrets, bindings, database columns or values stored in data: it breaks production or saved records.

### Shared standards

- The rules live outside this repository, in Portuguese. `../PADRAO-REPOSITORIOS.md` covers the repository itself. Before a change, read the matching file, and finish with its self-review:
  - `../DIRETRIZES-INTERFACE.md`: a screen, a style or an interface text.
  - `../DIRETRIZES-SEGURANCA.md`: code, configuration or infrastructure.
  - `../DIRETRIZES-BANCO-DADOS.md`: a schema, a migration or a query.
  - `../DIRETRIZES-ARQUITETURA.md`: a module, an API, an integration or error handling.
  - `../DIRETRIZES-TESTES.md`: any new behavior, any bug fix and the test suite.
  - `../DIRETRIZES-OPERACAO.md`: only if the next item says that operations are on.
- Interface: **App + Mobile**, level **2**. Security: **Web app/API**, level **2**. Database: **Cloudflare D1**, level **2**, and IndexedDB in the demo. Architecture: **Web app/API**, level **2**. Tests: **Web app/API**, level **2**. Operations: **off** until it has real users.
- Open an `../INTERFACE-*.md`, `../SEGURANCA-*.md`, `../BANCO-*.md`, `../ARQUITETURA-*.md`, `../TESTES-*.md` or `../OPERACAO-*.md` file only when a routing table asks for it. They are a repertoire to decide from, not a checklist.
- The published look, structure and contracts of this project win. Any other exception goes in "Exceptions to the standard", with a reason, an owner and a review date.

## Exceptions to the standard

- `docs/import-prompt.md` and `docs/import-example.txt` stay in pt-BR: they are product content.
- The value `ChatGPT` in `COMMENT_ORIGINS` (`lib/canonical-values.ts`) is product data and does not change.
- The scripts `sites-env`, `install-pnpm`, `run-framework` and `execution-profile` and the variable `SITES_PNPM_SHARED_STORE` stay: dev, build and CI depend on them.
- The Cloudflare resource names (`banco-questoes-*`) and the secret names do not change.
