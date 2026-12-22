# Performance

Measured on 2026-12-21 with the local production build. Goals: p95 under 500 ms on the main routes, no route above 1 s, and at most 1% of errors.

The limits that matter are those of the Cloudflare Free plan, not the code: 100,000 requests a day for the account, 10 ms of CPU and 50 subrequests per request, and 5 million D1 rows read a day.

> **Conditions.** The computer was also running a game (CPU between 60% and 80%), so the times are higher than on an idle machine. D1 queries, rows read, bytes and errors do not depend on that. For the same reason the Lighthouse performance score is **not** recorded here.

## API routes

`node --experimental-strip-types tests/load/measure-api.ts` runs every read and the main writes in Miniflare against a synthetic bank of 6 subjects, 3,000 questions, 20,000 attempts and 120 mock exams (`--plans` lists the scans of each query). D1 queries / rows read / median time:

| Route | Before | After |
| --- | --- | --- |
| Dashboard | 3 / 511,913 / 670 ms | 2 / 49,273 / 38 ms |
| Analytics, 30 days | 1 / 120,587 / 61 ms | 1 / 35,509 / 27 ms |
| Analytics, all time | 1 / 474,856 / 541 ms | 1 / 80,179 / 58 ms |
| Settings | 2 / 1,677,467 / 1,495 ms | 1 / 55,433 / 36 ms |
| Passages | 2 / 180,180 / 238 ms | 2 / 434 / 4 ms |
| Bank, first page | 4 / 30,269 / 39 ms | 2 / 15,575 / 13 ms |
| Bank, last page | 4 / 67,904 / 166 ms | 2 / 15,571 / 15 ms |
| Bank, text search | 4 / 18,940 / 540 ms | 2 / 9,637 / 274 ms |
| Catalog (`/api/meta`) | 2 / 7,028 / 14 ms | 1 / 6,932 / 12 ms |
| Question | 3 / 39 / 6 ms | 3 / 39 / 6 ms |
| Practice, available | 2 / 9,216 / 10 ms | 1 / 9,120 / 9 ms |
| Practice, start | 8 / 15,107 / 38 ms | 1 / 21,254 / 22 ms |
| Practice, one question | 6 / 264 / 8 ms | 4 / 130 / 7 ms |
| Practice, ten questions | 4 / 508 / 7 ms | 3 / 412 / 9 ms |
| Practice, answer | 4 / 39 / 11 ms | 4 / 39 / 12 ms |
| Notebook and review | 1 / 119,238 / 84 ms | 1 / 86,702 / 85 ms |
| Mark for review | 2 / 1 / 9 ms | 2 / 1 / 7 ms |
| History, first page | 1 / 40,418 / 13 ms | 1 / 20,409 / 7 ms |
| History, one subject | 1 / 15,369 / 14 ms | 1 / 15,369 / 15 ms |
| Mock exams, list | 1 / 3,959 / 5 ms | 1 / 3,959 / 4 ms |
| Mock exam | 3 / 592 / 9 ms | 3 / 592 / 8 ms |
| Mock exam, create | 26 / 20,063 / 100 ms | 4 / 12,215 / 49 ms |
| Mock exam, answer | 4 / 592 / 11 ms | 4 / 592 / 5 ms |
| Imports, list | 1 / 1,349 / 4 ms | 1 / 1,349 / 5 ms |
| Import | 2 / 293 / 7 ms | 2 / 293 / 7 ms |
| Classification queue | 1 / 600 / 9 ms | 1 / 600 / 8 ms |
| Sign-in history | 1 / 20 / 3 ms | 1 / 20 / 3 ms |

- `tests/query-budget.test.ts` fails when a route goes over its number of queries, when that number grows with the size of the bank (N+1) or when a route uses `SELECT *`.
- **Index.** `idx_questions_base_text` (migration `0009`) is the only new one: it took Passages from 150,180 to 434 rows read. The other scans read a whole table on purpose (totals over every attempt), and an index did not help them.
- 55 read answers were compared before and after. 54 are identical; in the other, a percentage of exactly 57.5 used to round down to 57 and now shows 58.

## Smart Placement

Not used. After the changes most reads take one or two D1 queries and no main route takes more than four, so there is little back and forth to save. It also could not be compared: Cloudflare only decides with steady traffic from several locations, and the API Worker answers one person. If a route ever needs many queries in sequence, a placement hint near ENAM, where the database is, is the option to measure.

## Pages

JavaScript and total downloaded with an empty cache, in the demo:

| Page | Before | After |
| --- | --- | --- |
| Dashboard | 425 / 644 KB | 380 / 599 KB |
| Practice | 365 / 527 KB | 371 / 533 KB |
| Mock exams | 344 / 506 KB | 349 / 511 KB |
| Notebook | 342 / 525 KB | 347 / 530 KB |
| Review | 328 / 487 KB | 329 / 489 KB |
| Bank | 352 / 611 KB | 357 / 616 KB |
| History | 339 / 575 KB | 344 / 580 KB |
| Analytics | 440 / 603 KB | 461 / 624 KB |
| Settings | 357 / 519 KB | 363 / 526 KB |

The dashboard varies between 350 and 380 KB from run to run, because it starts loading other pages in advance. The 5 KB more on most pages and the 20 KB more on Analytics came with the dependency updates of the same day, not with the code. Loading Recharts with `import()` does not make Analytics smaller; it lets the numbers appear before the chart arrives.

Lighthouse mobile, the categories that do not depend on the CPU: accessibility 100 on the eight pages measured (Review went from 96 to 100) and best practices 100, before and after.

## Load

`tests/load/visitor.js` (k6 2.4.0) opens the pages of the demo as a visitor does, reading 3 to 7 seconds between screens. It signs in once, in `setup()`, and every virtual user shares that cookie. Local run, 40 to 60 seconds per step:

| Users | Requests | p95 before | p95 after | Errors |
| --- | --- | --- | --- | --- |
| 10 | 80 | 54 ms | 100 ms (includes the first render of each page) | 0% |
| 100 | 783 | 63 ms | 36 ms | 0% |
| 1,000 | 11,766 (5,432 before) | **9.87 s** | 84 ms | 0% |

**Where it choked:** rendering the HTML of each page on the CPU, about 79 pages per second in one process, with everything else waiting in line. **Fix:** the demo pages are the same for every visitor, so `site/demo-page-cache.ts` renders each one once per isolate and language and only changes the CSP nonce. The owner's pages never go through it.

### Production

One minute per step, from Brazil, 1,290 requests in total (1.3% of the daily limit):

| Users | Requests | Median | p95 | Max | Errors |
| --- | --- | --- | --- | --- | --- |
| 10 | 118 | 67 ms | 115 ms | 320 ms | 0% |
| 100 | 1,172 | 63 ms | 113 ms | 487 ms | 0% |

```sh
k6 run -e VUS=10 -e BASE_URL=https://banco-questoes.gustavoabreudias86.workers.dev tests/load/visitor.js
```

The script refuses more than 100 users or 20,000 requests outside localhost. The 1,000-user step is local only: in production it would spend the daily limit of the whole account.
