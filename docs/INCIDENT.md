# Incident plan

For one owner and two Workers. Commands run from the repository root; for the API Worker add `--config worker/wrangler.jsonc`. Write down the time of each step.

## 1. Contain

Choose the smallest cut that stops the problem.

| Situation | Action | Effect |
| --- | --- | --- |
| Someone may have the owner's session | `wrangler secret put SESSION_SECRET` with a new random value | Ends every session at once. The demo keeps working. |
| The data is at risk, the public page is not | `wrangler secret put API_SHARED_SECRET --config worker/wrangler.jsonc` with a new value, and **do not** update the Site yet | The Site gets 502 from the API, so D1 and R2 are out of reach. The demo keeps working. |
| A bad version was published | `wrangler rollback` (same command with the config for the API Worker) | Goes back to the previous version. It does not undo migrations or data. |
| The site itself must go offline | Cloudflare dashboard → Workers & Pages → `banco-questoes` → Settings → Domains & Routes → disable the `workers.dev` address | The whole site stops answering. A later `wrangler deploy` turns the address on again, because `workers_dev` is `true`. |

Never delete the Workers, the database or the bucket to contain an incident: the evidence and the way back go with them.

If the Cloudflare, Google or GitHub account is the problem, start there: change the password, end the open sessions, check the second factor and revoke the API tokens (Cloudflare → My Profile → API Tokens) and the GitHub tokens.

## 2. Change the secrets

Change every secret that could have been seen, in this order. Details and effects are in [`infrastructure.md`](infrastructure.md#changing-a-secret).

1. `SESSION_SECRET` (Site).
2. `API_SHARED_SECRET` (API Worker), then the same value in `BANCO_QUESTOES_API_SECRET` (Site).
3. `GOOGLE_CLIENT_SECRET`: create the new one in the Google Cloud Console, save it in the Site, sign in once and delete the old one.
4. `ALLOWED_GOOGLE_EMAIL`, only if the Google account itself was lost.

If a secret reached Git, change it first; cleaning the history comes later and does not replace the change.

## 3. Investigate

- **Sign-ins:** Settings → Sign-in history shows the last 20. An unknown country or browser means someone used the owner's Google account.
- **Logs:** Cloudflare dashboard → each Worker → Observability. Filter by `event = request` and look for peaks of status 401, 403 or 429, writes at odd times and errors. The `id` is the same in both Workers. Logs last 7 days: export what matters on the first day.
- **Changes:** `wrangler deployments list` for each Worker, the commits on `main` and the GitHub alerts (secret scanning, code scanning, Dependabot).
- **Data:** compare the row counts with the last `summary.json` in `backups/`.

## 4. Restore

Follow [*Restoring D1*](infrastructure.md#restoring-d1). In short: write down the current bookmark (it is the way back and the evidence), find the bookmark of the last good minute, restore, and compare the row counts. Time Travel goes back 7 days; beyond that, use the last folder in `backups/`. R2 has no Time Travel, so images come only from the backup.

## 5. Tell someone

The database holds the study data of a single person, the owner, and visitors leave nothing on the server. An incident here normally needs no notice.

It does when personal data of **another person** may have been exposed with relevant risk or harm, for example an imported document with someone's name and contact, or a flaw that exposed visitors. Then:

- tell the ANPD and the people affected within 3 business days of knowing about it. Small agents, individuals included, have twice as long;
- say what happened, which data, the risk, what was done and how to get in touch;
- keep the record for 5 years, even when nobody had to be told.

## 6. Record

Add an entry below for each incident, without personal data or secrets: date, what happened, how it was noticed, what was done, the cause and what changed so that it does not happen again.

_No incident so far._
