# Changelog

All notable changes to this project are recorded in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html). The notes of the versions before 1.2.2 are in the [releases](https://github.com/gustavodias-hash/question-bank/releases).

## [1.2.2] - 2026-12-23

### Fixed

- The import recognizes the model that the screen shows in English. It accepts `QUESTION`, `OPTIONS`, `TRUE` and `FALSE`, `ANSWER KEY`, `ANSWER` and `CORRECT ANSWER`, `ANNULLED`, `COMMENT`, `EXPLANATION` and `SOLUTION`, `PASSAGE` and `BASE TEXT`, and `TEXT FOR QUESTIONS 1 TO 3`, also in the separate answer key and next to the figures of a DOCX. The Portuguese format did not change.
- A question written with the English terms, without `IDIOMA:`, enters as English.
- In the analytics chart, the dots of the dashed line have a solid outline.

### Security

- `es-toolkit`, which the chart library uses, goes from 1.50.0 to 1.54.0 ([GHSA-mc5p-3gj7-h877](https://github.com/advisories/GHSA-mc5p-3gj7-h877)).

[1.2.2]: https://github.com/gustavodias-hash/question-bank/compare/v1.2.1...v1.2.2
