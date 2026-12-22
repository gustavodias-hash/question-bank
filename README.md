# Question Bank

A study app for multiple-choice exams, with practice sessions, timed mock exams, an error notebook and analytics.

**English** · [Português](README.pt-BR.md)

[![CI](https://github.com/gustavodias-hash/question-bank/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gustavodias-hash/question-bank/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**[Open the live demo](https://banco-questoes.gustavoabreudias86.workers.dev)**, no account needed

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/practice-desktop-dark.webp">
  <img src="docs/screenshots/practice-desktop-light.webp" alt="Practice session: a physics question with the figure of an RC circuit and one answer selected">
</picture>
</p>

> The questions, exams and institutions of the demo are fictional.

Question Bank keeps exam questions in one place and turns them into practice, mock exams and reviews. Each answer records how sure you were, so a lucky guess weighs less than something you know. The full app is private to its owner, behind a Google sign-in, and the public demo offers the same screens with sample data. The interface is in English and Brazilian Portuguese.

**Stack:** TypeScript, React, Next.js (App Router, on vinext), Tailwind CSS, Cloudflare Workers, D1 and R2.

## Try it

Open the [live demo](https://banco-questoes.gustavoabreudias86.workers.dev) and click **Try Demo**. It comes with questions on algorithms, calculus, discrete mathematics and physics, 15 in English and 15 in Portuguese, and with a history of answers, so the analytics and the review queue are already filled in.

You can answer, create, import and delete anything. The changes stay in your browser, and **Reset demo** brings the initial data back.

## Features

- Practice sessions built from combined filters: question language, subject, topic, exam board, year, difficulty, your own history and free text
- Mock exams divided by subject, with a count-up timer or a time limit, and the scores of the previous ones
- Error notebook with the questions you missed, guessed or marked
- Review queue ordered by fixed rules, from your history, the time since the last review and your mastery of each topic
- Analytics with accuracy, mastery weighted by confidence, a daily trend and the topics to focus on
- Import from TXT, DOCX and PDF, with a search for duplicates and a review before anything enters the bank
- Light and dark themes

## Screenshots

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/mock-exam-desktop-dark.webp">
        <img src="docs/screenshots/mock-exam-desktop-light.webp" alt="Mock exam in progress, with the progress bar, the timer and the map of the ten questions">
      </picture>
      <br><sub>Mock exam in progress</sub>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/analytics-desktop-dark.webp">
        <img src="docs/screenshots/analytics-desktop-light.webp" alt="Analytics, with accuracy, mastery, the daily trend and the topics in focus">
      </picture>
      <br><sub>Analytics</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/review-desktop-dark.webp">
        <img src="docs/screenshots/review-desktop-light.webp" alt="Recommended review, with the queue of questions and the priority topics">
      </picture>
      <br><sub>Recommended review</sub>
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/practice-mobile-dark.webp">
        <img src="docs/screenshots/practice-mobile-light.webp" width="160" alt="The same practice session on a phone">
      </picture>
      <br><sub>Practice on a phone</sub>
    </td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
    B["Browser"] -->|HTTPS| S["Site Worker<br/>sign-in, session and pages"]
    S -->|"Service Binding<br/>and shared secret"| A["API Worker<br/>rules and SQL, no public address"]
    A --> D1[("D1<br/>questions and answers")]
    A --> R2[("R2<br/>images")]
    B -.->|"demo session"| I[("IndexedDB<br/>sample workspace")]
```

The Site Worker checks the session, serves the pages and passes each request to the API Worker, which holds the rules and talks to the database. A demo session never gets that far, because its requests are answered inside the browser. The parts are described in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#architecture).

## Technical decisions

- **API without a public address.** Only the Site reaches the API Worker, through a Service Binding. The API still checks a shared secret and answers a fixed list of routes.
- **Demo without a server.** Visitors get a workspace they can change without touching the owner's database. The demo implements the same API over IndexedDB and shares the grading, metrics and import code with the real one, and tests check that a demo session never calls the API.
- **Queries that fit the free plan.** D1 allows 50 queries per request and 100 parameters per query there. A filter travels as one JSON parameter, each imported document is written in one batch, and a test fails when a route goes over its number of queries.
- **Rules instead of AI in the review queue.** The same history always gives the same order, and each question shows its points.
- **Contrast checked by tests.** Both themes come from one set of color tokens, and a test fails when a text drops below 4.5:1 or the border of a control below 3:1.

## Quality

- **Tests:** on each push, CI checks the types, the style and the dependencies, tests the interface, the sign-in and the demo, runs the API against a temporary local database, and opens the built app in a real browser to go through the main flows with the keyboard only.
- **Speed:** with 100 simultaneous visitors in production, 95% of the requests took up to 113 ms and none failed, on 2026-12-21. The method, the Lighthouse scores and the cost of each query are in [docs/performance.md](docs/performance.md).
- **Security:** strict Content Security Policy, limits on requests, and images checked by their content and stored without metadata. The details are in [docs/infrastructure.md](docs/infrastructure.md#security).
- **Privacy:** no analytics and no tracking cookies. What is stored, and for how long, is in [docs/privacy.md](docs/privacy.md).

## Development

With Node.js 22.19 or later:

```sh
git clone https://github.com/gustavodias-hash/question-bank.git
cd question-bank
npx --yes pnpm@11.25.0 install --frozen-lockfile
npm test
```

Running the app needs two small configuration files and a local database. The steps, the commands, the project structure and the deployment are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## How it was built

I defined the product, its features and its rules. The code was written with AI coding agents, mainly Claude Code, and I reviewed each change.

## Credits

The fonts are [Source Serif 4](https://github.com/adobe-fonts/source-serif), [Source Sans 3](https://github.com/adobe-fonts/source-sans) and [Source Code Pro](https://github.com/adobe-fonts/source-code-pro), by Adobe, under the SIL Open Font License 1.1. The interface uses [shadcn/ui](https://ui.shadcn.com), [Radix UI](https://www.radix-ui.com) and [Lucide](https://lucide.dev), and PDF files are read with [PDF.js](https://mozilla.github.io/pdf.js/), by Mozilla, under the Apache License 2.0.

## License

MIT © 2026 [Gustavo Abreu Dias](https://github.com/gustavodias-hash)
