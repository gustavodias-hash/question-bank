# Development

## Environment

You need Git, Node.js 22.19 or later and pnpm 11.25.0, which `npx` downloads by itself:

```sh
git clone https://github.com/gustavodias-hash/question-bank.git
cd question-bank
npx --yes pnpm@11.25.0 install --frozen-lockfile
```

The lockfile is `pnpm-lock.yaml`. Do not create a `package-lock.json`.

## Run the app locally

The app is made of two Workers. The Site runs on `http://localhost:5173` and the API on `http://127.0.0.1:8787`, with a local D1 and R2 kept in `.wrangler/`. Nothing here touches production.

1. Create the two configuration files, which Git ignores, from their templates:

   | File | Template | What to fill in |
   |---|---|---|
   | `.dev.vars` | `frontend.dev.vars.example` | `SESSION_SECRET`, with at least 32 random characters, and `BANCO_QUESTOES_API_SECRET`, also random |
   | `worker/.dev.vars` | `worker/dev.vars.example` | `API_SHARED_SECRET`, with the same value as `BANCO_QUESTOES_API_SECRET` |

2. Build the API and create the local database:

   ```sh
   node worker/build.mjs
   node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 migrations apply DB --local --config worker/wrangler.jsonc --persist-to .wrangler/worker-state
   ```

3. Start the API in one terminal:

   ```sh
   node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js dev --config worker/wrangler.jsonc --local --persist-to .wrangler/worker-state --ip 127.0.0.1 --port 8787 --inspector-port 0
   ```

4. Start the Site in another one:

   ```sh
   npm run dev
   ```

5. Open `http://localhost:5173/auth/dev-login?return_to=/` to enter as the owner, with an empty database. This route needs `LOCAL_MOCK_AUTH="1"`, works only over HTTP on the same computer and answers 404 anywhere else. **Try Demo**, on the sign-in page, also works.

Build the API again (step 2, first command) after a change in `worker/`, `lib/` or `db/`.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Site with automatic reload |
| `npm test` | Tests of the Site, with `node:test` and JSDOM |
| `npm run test:worker` | Builds the API and tests it in Miniflare, with a temporary D1 and R2 |
| `npm run test:browser` | Builds the Site and opens it in headless Chromium, in the demo: automatic accessibility checks and the main flows with the keyboard only |
| `npm run typecheck` | TypeScript, which must report no errors |
| `npm run lint` | ESLint |
| `npm run knip` | Files and dependencies that nothing uses |
| `npm run build` | Site, to `dist/` |
| `node worker/build.mjs` | API, to `worker/dist/` |
| `npm run db:generate` | New migration after a change in `db/schema.ts` |

To run a single test file:

```sh
node --experimental-strip-types --test tests/site-auth.test.ts
```

The browser tests need Chromium, downloaded once:

```sh
node node_modules/@playwright/test/cli.js install --only-shell chromium
```

CI runs the type check, the lint, knip, the three groups of tests and `pnpm audit` on each push and pull request. The browser tests run in a job of their own, which keeps the Playwright report for 7 days when it fails.

## Project structure

```text
app/          pages and /api/* proxies (Next.js App Router)
components/   one folder per page, plus shell/, shared/, providers/, demo/ and ui/ (shadcn)
lib/          rules without interface, translations, demo workspace and server helpers
site/         entry of the Site Worker, Google sign-in, session and security headers
worker/       API Worker: list of routes and handlers of /v1/*
db/, drizzle/ schema and migrations
tests/        tests, fixtures, helpers and load tests
docs/         this file, infrastructure, performance, privacy, incidents and import format
scripts/      development, build, backup, monitoring and tests
```

## Architecture

### Site Worker

`site/worker.ts` receives every request that is not a static file. It handles the Google sign-in (Authorization Code with PKCE and a signed `state` cookie), checks the signed session cookie, removes any identity header sent by the browser and adds its own. Without a session, a page redirects to the sign-in and an API call gets 401. Pages accept only GET and HEAD.

The files in `app/api/` have no rules. Each one turns `/api/x` into `/v1/x`, adds the shared secret and calls the API through the Service Binding.

### API Worker

`worker/index.ts` compares the secret in constant time and looks the route up in a fixed list. The handlers in `worker/domain/api/` run prepared SQL statements on D1 and keep the images in R2. Drizzle is used only for the schema (`db/schema.ts`) and to generate the migrations in `drizzle/`.

A new route needs a handler, an entry in the list of `worker/index.ts` and a proxy in `app/api/`.

### Demo mode

A demo session is separated from the real data twice:

- **In the browser,** `components/demo/demo-runtime.tsx` answers `/api/*` from a workspace saved in IndexedDB. It is loaded only in demo sessions.
- **On the server,** `lib/server/api-proxy.ts` answers any session that is not the owner's from sample data, before reading the secret of the API or calling the Service Binding.

`lib/demo/` implements the API over that workspace, with the same rules, JSON and messages as the real one. A change in the contract of a route must be made in both places.

The demo has the same 15 questions in English (`lib/demo/dataset.ts`) and in Portuguese (`lib/demo/dataset-pt-br.ts`), each with its own passages, figures and fictional exams. Subjects, topics and difficulties are shared, and their names follow the language of the interface until the visitor renames them. The history and the finished mock exam use the questions of the language of the first visit; **Reset demo** rebuilds everything in the current one. Increase `DEMO_STATE_VERSION` (`lib/demo/state.ts`) when the sample data or its shape changes, so that workspaces already saved in browsers are rebuilt.

### Limits of D1

| Limit of the free plan | How the code deals with it |
|---|---|
| 100 parameters per query | Lists of ids and filters go as one JSON parameter, opened in SQL with `json_each` |
| 50 queries per request | Each imported document is written with one `db.batch()`, which counts as one query and is a transaction. A request takes up to 40 imported questions or 2 confirmations, and the interface divides larger selections (`lib/import-batch.ts`) |

`tests/query-budget.test.ts` fails when a route goes over its number of queries or when that number grows with the size of the bank.

### Content and images

- Statements, passages and comments become text and code blocks through `components/shared/study-text.tsx`, which uses only React text nodes. Content written by a person never becomes HTML.
- An image must match its type in the first bytes, in the extension and in the size limits (`lib/media-validation.ts`). It is stored without metadata.
- Fonts are served by the site itself, from `public/fonts/`.

### Themes

The colors of both themes are tokens in `app/globals.css`. Tests read them and require a contrast of 4.5:1 for texts and 3:1 for the borders of controls and the focus ring. The choice of theme is also saved in a cookie, so the sign-in page opens in the right one.

## Screenshots

The images in `docs/screenshots/` show the demo at 1440 × 900 and at 390 × 844 (double density), in both themes, without scrollbars, in WebP up to about 150 KB. Each one exists in English and, with `-pt` at the end of the name, in Portuguese, with questions in that language: `README.md` uses the first and `README.pt-BR.md` the second. `scripts/social-preview.html`, which renders `docs/social-preview.png`, uses `practice-desktop-light.webp`, so keep that name.

## Deployment

**Deploy the API before the Site.** The Service Binding of the Site works only when the API exists, and a new Site may depend on new routes.

1. API: run `node worker/build.mjs`, apply the new migrations with `wrangler d1 migrations apply DB --remote --config worker/wrangler.jsonc` and then run `wrangler deploy --config worker/wrangler.jsonc`.
2. Site: run `npm run build` and then `wrangler deploy --config dist/server/wrangler.json`.

The secrets of production are saved with `wrangler secret put`, never in a file. Their names, the bindings, the backup and the monitoring are in [infrastructure.md](infrastructure.md), and what to do about a security incident is in [INCIDENT.md](INCIDENT.md).
