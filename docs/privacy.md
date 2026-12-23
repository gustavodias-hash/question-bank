# Personal data record

Last updated: 2026-12-23. Controller: Gustavo Abreu Dias, gustavoabreudias86@gmail.com.

Only the owner has an account. Visitors use the demo, which runs in their own browser. The public summary is the page `/privacy` (texts in `lib/i18n/privacy.ts`); change both together.

## What is stored

| Data | Whose | Purpose and legal basis (LGPD, art. 7) | Where | Kept for |
| --- | --- | --- | --- | --- |
| Session: signed cookie with the e-mail, the role and the sign-in time | Owner | Sign-in. The owner's own data, needed to provide the service (V) | The browser only; nothing on the server | 30 days |
| Session of the demo: signed cookie with a fixed, fictional identity | Visitor | Open the demo they asked for (V) | The browser only | 2 hours |
| OAuth cookie: random state and PKCE verifier | Owner, or anyone who starts a Google sign-in | Protect the sign-in against forgery. Legitimate interest (IX) | The browser only | 10 minutes |
| Sign-in history: date, country and browser name, never the IP | Owner | Notice a sign-in that was not theirs. Legitimate interest (IX) | D1, table `access_log` | 12 months; older records are deleted at each new sign-in |
| Study content: questions, answers, mock exams, passages, images, imports | Owner | The purpose of the app (V) | D1 and R2 | Until the owner deletes it; D1 Time Travel keeps 7 more days |
| Time zone of the browser, such as `America/New_York` | Owner | Count each answer on the day of the person (V) | Sent with the reads of the dashboard, Analytics and the notebook; never stored | Only during the request |
| Language and theme: cookies `locale` and `theme`, `localStorage` | Everyone | Remember a choice the person made (V) | The browser only | 1 year, or until the site data is cleared |
| Demo workspace: IndexedDB `banco-demo-workspace` | Visitor | Let the demo save changes (V) | The browser only; never sent | Until "Reset demo" or the site data is cleared |
| IP address | Everyone | Limit repeated requests. Legitimate interest (IX) | Counters of Cloudflare's rate limiter; the app never stores or logs it | About 1 minute |
| Technical logs: route without identifiers, method, status, duration, request id | Everyone, without identifying anyone | Find failures. Legitimate interest (IX) | Cloudflare Workers Logs | 7 days |
| Traces of the API Worker: time of each D1 and R2 call | Owner | Find slow queries. Legitimate interest (IX) | Cloudflare Workers Traces | 7 days |
| Backup made by `scripts/backup.mjs` | Owner | Recover the data | `backups/` on the owner's computer, ignored by Git | Delete older copies when a new one has been checked |

An e-mail other than the owner's is compared in memory during the sign-in and discarded.

## Decisions

- **No cookie banner.** Every cookie is strictly necessary for something the person asked for, so consent is not needed; `/privacy` lists them. A cookie for analytics or advertising would change this.
- **Cloudflare's invocation logs are off** (`invocation_logs: false`) because they store the visitor's IP and all request headers. `lib/request-log.ts` writes one line per request instead, and query strings are redacted.
- **Traces are off in the Site Worker** because they would store the visitor's city and browser. They are on in the API Worker, which only answers the owner.

## Processors

| Processor | What it does | Terms |
| --- | --- | --- |
| Cloudflare | Hosting, D1, R2, rate limiting, logs. Data in Eastern North America (ENAM) | [Data processing addendum](https://www.cloudflare.com/cloudflare-customer-dpa/) |
| Google | Confirms the owner's identity (OAuth, scopes `openid email`) | [Privacy policy](https://policies.google.com/privacy) |

GitHub hosts the code and runs the scheduled check of the public pages, without personal data.

## Requests

Requests under art. 18 arrive at the contact address and are answered within 15 days. The owner can delete each record in the app and export everything with `scripts/backup.mjs`. For a visitor, the server has nothing to show or delete: clearing the site data in the browser erases it all.

What to do after a leak is in [`INCIDENT.md`](INCIDENT.md).
