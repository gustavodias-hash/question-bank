# Variables, bindings and data

Hosted on the owner's Cloudflare account, with two Workers:

```text
Browser → Site "banco-questoes" (https://banco-questoes.gustavoabreudias86.workers.dev)
        → Service Binding API → Worker "banco-questoes-api-v2" (no public URL)
        → D1 banco-questoes-db-v2 (DB) + R2 banco-questoes-midia-v2 (MEDIA)
```

## Site (`wrangler.jsonc` in the root)

All the values below are **secrets** (`wrangler secret put NAME`). They never go in `wrangler.jsonc` or in the repository.

| Name | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID` | OAuth 2.0 client ID ("Web application" type) from the Google Cloud Console. |
| `GOOGLE_CLIENT_SECRET` | Client secret of the same OAuth client. |
| `SESSION_SECRET` | HMAC key (at least 32 characters) that signs the session cookie. Changing it ends every session. |
| `ALLOWED_GOOGLE_EMAIL` | The only Google e-mail with access. Requires `email_verified === true`. Changing it ends the old e-mail's sessions. |
| `BANCO_QUESTOES_API_SECRET` | Secret shared with the API; must equal `API_SHARED_SECRET`. |

| Binding | Type | Target |
| --- | --- | --- |
| `API` | Service Binding | Worker `banco-questoes-api-v2` |

Callback to register in the Google Cloud Console (Authorized redirect URIs):
`https://banco-questoes.gustavoabreudias86.workers.dev/auth/google/callback`

Only in the local `.dev.vars` (never in production):

| Name | Purpose |
| --- | --- |
| `BANCO_QUESTOES_API_URL` | `http://127.0.0.1:8787/`: the proxy calls the local Worker over HTTP instead of the Service Binding. Accepted only when the incoming request itself arrives over loopback. |
| `LOCAL_MOCK_AUTH` | `"1"` enables `/auth/dev-login` (simulated sign-in for Playwright), only on `http://localhost` / `127.0.0.1`. |

## API Worker (`worker/wrangler.jsonc`)

| Name | Type | Resource |
| --- | --- | --- |
| `API_SHARED_SECRET` | Secret | Same value as the Site's `BANCO_QUESTOES_API_SECRET`. |
| `DB` | D1 binding | `banco-questoes-db-v2`, UUID `020852a6-a2e0-4f25-ac6d-d32a6bdf8bf3`, ENAM region (created on 2026-12-04). |
| `MEDIA` | R2 binding | Private bucket `banco-questoes-midia-v2`, ENAM location hint (created on 2026-12-04). |

`workers_dev: false`: the API has no public URL and answers only callers that have the binding and the correct Bearer token.

## Data outside the repository

- D1 records and R2 objects.
- Secrets and access configuration.
- Preferences saved in each device's browser.

`db/schema.ts` and `drizzle/` define the database structure; they are not a backup of the records.

## Dependency audit

`pnpm audit --audit-level high` reports nothing (checked on 2026-12-21). Transitive packages are kept current through `pnpm-lock.yaml`; there are no overrides. Two packages stay below their newest major on purpose: `@cloudflare/vite-plugin` on 1.x, because 2.x no longer reads `wrangler.jsonc`, and `eslint` on 9.x, because the plugins of `eslint-config-next` do not accept 10 yet.

Known moderate advisories, to review by 2027-03-21:

| Package | Comes from | Why it does not reach production |
| --- | --- | --- |
| `esbuild` 0.18.20 | `drizzle-kit` → `@esbuild-kit/esm-loader` (abandoned) | Only runs on the developer's machine for `npm run db:generate`; its dev server is never started. |
| `fflate` 0.7.3 | `vinext` → `@vercel/og` → `satori` (exact pin) | The app does not use `next/og`, so neither package is in `dist/`. |
| `minimatch` 10.2.5 (2 advisories) | `eslint-config-next` → `@typescript-eslint` | Lint only, over this repository's own file names. |
