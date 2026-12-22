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
| `AUTH_LIMITER`, `DEMO_LIMITER`, `WRITE_LIMITER` | Rate Limiting | Namespaces 52001, 52002 and 52003 (see *Security*). |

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

## Security

### Trust boundaries

| Boundary | What it trusts | What it checks |
| --- | --- | --- |
| Browser → Site gate (`site/worker.ts`) | Nothing | Origin of writes, request limits, the session signature, the owner's e-mail and the role. Identity headers sent by the client are removed. |
| Site app → API proxy (`lib/server/api-proxy.ts`) | The identity set by the gate | Only an explicit `owner` goes on. Requests that erase data also need a recent sign-in. |
| Site → API Worker | Only the Service Binding, plus a Bearer secret compared in constant time | A fixed list of routes. The Worker has no public URL. |
| API Worker → D1 and R2 | Its own bindings | Parameterised SQL, validated input, object keys generated as UUIDs. |

**Demo isolation.** A demo session never reaches the API Worker, D1 or R2. In the browser, `/api/*` is answered from IndexedDB; on the server, the proxy answers demo sessions in memory before it reads the API secret or the binding.

### Response headers

`site/security-headers.ts` adds the headers to every answer of the Site Worker; `public/_headers` covers the static files, which are served without running it. A header already set by a route is kept: the login page needs `Referrer-Policy: same-origin` (with `no-referrer`, Chrome would send `Origin: null` in the demo form) and uploaded images have their own CSP.

| Header | Value |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'nonce-…'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' data:; font-src 'self'; worker-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` (`same-origin` on the login page) |
| `Permissions-Policy` | Camera, microphone, geolocation, payment, USB, sensors and screen capture turned off |
| `Cross-Origin-Opener-Policy` | `same-origin` |

- **Scripts:** vinext writes its hydration data in inline scripts and `next-themes` adds one more. The gate creates a nonce per response and passes it in the request headers `content-security-policy` (read by vinext) and `x-nonce` (read by `app/layout.tsx`). There is no `'unsafe-inline'` for scripts. Answers written by the gate itself, the login page included, use `script-src 'none'`.
- **Styles** keep `'unsafe-inline'`: React `style` attributes, Radix, Sonner and Recharts write inline styles, and a nonce does not apply to attributes.
- `blob:` images are the demo's uploads; `data:` is how the importer reads the figures of a DOCX.
- `npm run dev` adds `'unsafe-eval'`, because React's development build needs it. The production build does not contain it.

### Origin and request limits

Every POST, PUT, PATCH and DELETE to `/api/*` and `/auth/*` must come from the Site itself (`Origin` equal to the Site's, or `Sec-Fetch-Site: same-origin` when there is no `Origin`). Anything else gets 403 before the session is read.

Pages only accept GET and HEAD. Once the session is checked, any other method outside `/api/` gets 405 with `Allow: GET, HEAD`, for the owner and the demo alike, and never reaches vinext. The app has no Server Actions, and the React Server Components decoder, where the critical `react-server-dom-webpack` flaw was, is only reached this way. A new write goes in an `/api/*` route.

| Limit | Key | Requests per minute |
| --- | --- | --- |
| `/auth/google/start`, `/auth/google/callback` | Route + IP | 10 each |
| `/auth/demo` | IP | 5 |
| Writes to `/api/*` | Session (digest of the cookie) | 120 |

Above the limit the answer is 429 with `Retry-After: 60`, in the active language. Cloudflare counts per location and approximately, so these limits slow abuse down; they are not exact quotas. If the limiter fails, the request goes on, because the other checks still apply. A large import waits for `Retry-After` and continues.

### Sessions

- The owner's session lasts 30 days and the demo's 2 hours. The cookie is `__Host-`, `HttpOnly`, `Secure` and `SameSite=Lax`. Sessions created before this rule keep their 180 days; rotate `SESSION_SECRET` to end them.
- **Recent sign-in.** The session stores when the owner signed in (`auth_time`). These requests need a sign-in from the last 15 minutes: maintenance, every DELETE, bulk deletions, merging entries, discarding an import, and changing the subject or topic of questions in bulk (it clears the levels below). Otherwise the answer is 401 `REAUTH_REQUIRED` and the interface offers a new Google sign-in that returns to the same screen. The list is in `lib/server/recent-login.ts`.
- **Sign-in history.** Each Google sign-in of the owner stores the date, the country (`request.cf.country`) and a short browser name in the D1 table `access_log`. The IP is never sent or stored. The local mock sign-in and the demo are not recorded. Settings shows the latest 20. Each new sign-in deletes the records older than 12 months ([`privacy.md`](privacy.md)).

### Uploads

- PNG, JPEG and WebP only, up to 8 MB; the type is checked by the first bytes and must match the extension. SVG is refused.
- Images over 8,000 px on a side or 40 megapixels are refused from the header, without decoding (`lib/image-metadata.ts`).
- EXIF, GPS, XMP, comments, thumbnails and trailing data are removed before the file goes to R2. Only the rotation of a phone photo is written back. Images stored before this rule still have their metadata.
- `GET /api/media/:id` needs a session and answers with `nosniff`, `Content-Disposition: attachment` and `Content-Security-Policy: sandbox`. `<img>` still shows it; opened directly, it downloads.

### Changing a secret

Run from the repository root; Wrangler asks for the value, so it stays out of the shell history. Each command publishes at once. For the API Worker add `--config worker/wrangler.jsonc`.

| Secret | How to change it | Effect |
| --- | --- | --- |
| `SESSION_SECRET` | `wrangler secret put SESSION_SECRET` with 32 or more random characters | Ends every session, owner and demo. |
| `GOOGLE_CLIENT_SECRET` | Create a second secret in the Google Cloud Console, `wrangler secret put GOOGLE_CLIENT_SECRET`, sign in once, then delete the old one there | None for open sessions. |
| `GOOGLE_CLIENT_ID` | Same command, together with the secret of the new client and its registered callback | Sign-in fails until both match. |
| `ALLOWED_GOOGLE_EMAIL` | `wrangler secret put ALLOWED_GOOGLE_EMAIL` | Ends the old e-mail's sessions. |
| `API_SHARED_SECRET` and `BANCO_QUESTOES_API_SECRET` | Put the same new value in the API Worker (`API_SHARED_SECRET`) and then in the Site (`BANCO_QUESTOES_API_SECRET`) | The API answers 502 between the two commands. |

If a secret leaks, change it first and clean the history afterwards.

### Restoring D1

D1 Time Travel restores the database to any minute of the last 7 days (Free plan). A restore overwrites the current data, so write down the current bookmark first; it is the way back.

```sh
wrangler d1 time-travel info DB --config worker/wrangler.jsonc                                      # current bookmark
wrangler d1 time-travel info DB --config worker/wrangler.jsonc --timestamp=2026-12-21T12:00:00Z     # bookmark of a past moment
wrangler d1 time-travel restore DB --config worker/wrangler.jsonc --bookmark=<bookmark>
```

R2 has no Time Travel: images deleted after that moment do not come back, and `GET /api/media/audit` lists the records without a file. For a copy that outlives the 7 days, use the backup below. The steps for a security incident are in [`INCIDENT.md`](INCIDENT.md).

### Backup of D1 and R2

```sh
node scripts/backup.mjs --remote
```

It reads production and writes nothing there. The result is a folder in `backups/` (ignored by Git) with `d1.sql`, the images in `r2/` and `summary.json` with the rows of each table. The script loads the SQL into an empty database and checks the references and the size of every image, so a copy that ends without an error can be restored. D1 answers no other query while it exports: run it when nobody is studying. The copy contains all the study data; keep it on an encrypted disk. Make one a month and before each migration that changes data.

To restore into a **new, empty** database: `wrangler d1 execute <new database> --remote --file=backups/<date>/d1.sql`, then `wrangler r2 object put banco-questoes-midia-v2/<key> --remote --file=backups/<date>/r2/<key>` for each missing image. `--local` instead of `--remote` rehearses the script with Wrangler's local state.

## Monitoring

- **Scheduled check** (`.github/workflows/monitor.yml`, `scripts/monitor.mjs`): one demo sign-in and 45 page requests. The schedule asks for one run an hour, but GitHub decides when it runs, and it delays or skips many of them; `gh run list --workflow monitor.yml` shows the real ones. That makes at most 1,100 requests a day out of the 100,000 of the Free plan. It fails, and GitHub sends an e-mail, when an answer is not the expected one or the p95 passes 1 s. GitHub turns the schedule off after 60 days without activity in the repository; turn it on again in the Actions tab.
- **Logs** (`observability` in both `wrangler.jsonc`): one line per request from `lib/request-log.ts`, with the route without identifiers, the method, the status, the duration and an id that joins the two Workers. Cloudflare's invocation logs are off and query strings are redacted, because they would store the visitor's IP and headers.
- **Traces:** on in the API Worker, where they show the time of each D1 and R2 call; off in the Site, where they would store the visitor's city and browser.
- Logs and traces share 0.5 GB a day on the Free plan and last 7 days. Nothing is exported to another service.

### Dependencies

The CI fails when `pnpm audit --audit-level high` finds something. Dependabot reads the pnpm 11 lockfile and opens weekly updates for npm and GitHub Actions, waiting 7 days after each release; security updates do not wait. Vulnerabilities are reported as described in `SECURITY.md`.

## Dependency audit

`pnpm audit` reports no known vulnerability of any severity (checked on 2026-12-21). Two packages stay below their newest major on purpose: `@cloudflare/vite-plugin` on 1.x, because 2.x no longer reads `wrangler.jsonc`, and `eslint` on 9.x, because the plugins of `eslint-config-next` do not accept 10 yet.

Transitive packages are kept current through `pnpm-lock.yaml`. `pnpm-workspace.yaml` has two overrides, for parents that still ask for a vulnerable version; remove each one when its parent moves on:

| Override | Parent | Used for |
| --- | --- | --- |
| `esbuild` 0.25.12 | `drizzle-kit` → `@esbuild-kit/core-utils` (abandoned) | `npm run db:generate` only. |
| `fflate` 0.7.5 | `vinext` → `@vercel/og` → `satori` (exact pin on 0.7.3) | Nothing: the app does not use `next/og`, so it is not in `dist/`. |
