# Performance

Measured on 2026-12-21 with the local production build. Goals: p95 under 500 ms on the main routes, no route above 1 s, and at most 1% of errors.

The limits that matter are those of the Cloudflare Free plan, not the code: 100,000 requests a day for the account, 10 ms of CPU and 50 subrequests per request, and 5 million D1 rows read a day.

> **Conditions.** The computer was also running a game (CPU between 60% and 80%), so the times are higher than on an idle machine. D1 queries, rows read, bytes and errors do not depend on that. The Lighthouse scores were measured on another machine (see *Lighthouse* below).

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
- **Days in the time zone of the person (2026-12-23).** Seven reads were compared with version 1.2.2 on the same bank, 30 times each, alternating the versions. The rows read are the same. With New York, which changes its clocks: Analytics of 30 days 18.5 to 17.0 ms, 90 days 26.4 to 22.8 ms, notebook of 30 days 53.0 to 43.8 ms and dashboard 27.9 to 28.5 ms. Only Analytics of all time got slower, from 46.8 to 52.9 ms, because each answer has its own offset.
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

### Lighthouse

Lighthouse 13.9.1 mobile, median of 3 runs, production build served locally in demo mode, on an idle Linux machine with 2 cores. Before is commit `324f7bb` and after is `7921a85`; `7fb1f07` was measured later on the same machine with the same method. Performance / LCP / TBT:

| Page | Before | After | `7fb1f07` |
| --- | --- | --- | --- |
| Dashboard | 86 / 4.1 s / 94 ms | 85 / 4.4 s / 99 ms | 100 / 0.9 s / 27 ms |
| Practice | 82 / 4.5 s / 240 ms | 95 / 0.9 s / 258 ms | 91 / 0.9 s / 372 ms |
| Bank | 95 / 0.9 s / 256 ms | 98 / 0.9 s / 180 ms | 93 / 0.9 s / 306 ms |
| Analytics | 89 / 0.9 s / 443 ms | 93 / 0.9 s / 323 ms | 88 / 0.9 s / 477 ms |
| Review | 100 / 0.9 s / 65 ms | 99 / 0.9 s / 93 ms | 100 / 0.9 s / 52 ms |
| Settings | 78 / 4.6 s / 265 ms | 79 / 4.6 s / 243 ms | 92 / 1.0 s / 358 ms |

After the changes, accessibility and best practices are 100 on the six pages and CLS is at most 0.021.

The goal is 90. How to read the differences:

- **Settings: fixed.** It showed only the title and a skeleton until the API answered. In 5 interleaved measurements, `7921a85` stayed between 73 and 77 with an LCP of 4.6 s; after the fix, which puts the fixed titles and texts in the first HTML, the LCP dropped to 0.9 s.
- **Dashboard: the score depends on the demo content.** When the statement of a recent question falls on the first screen, it becomes the LCP and the score is close to 85; when it does not, the score is between 94 and 100. The same commit, `7921a85`, gave both results.
- **TBT varies a lot on this machine** (from 166 to 823 ms on Analytics, with the same commit), so differences of up to 10 points between versions prove neither a gain nor a loss. That is the case of Analytics, at 88.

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
