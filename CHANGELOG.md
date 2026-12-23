# Changelog

All notable changes to this project are recorded in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html). The notes of the versions before 1.2.2 are in the [releases](https://github.com/gustavodias-hash/question-bank/releases).

## [1.3.0] - 2026-12-23

### Added

- The import reads options in small letters: `a) Rome`, `(a) Rome` and `a. Rome`. They need a sequence that starts at `a` and never skips a letter, and a list inside the statement of a question with capital letters is still text.
- The import reads the answer with the text of the option (`Answer: B) Paris`, `Answer: B. Paris`, `Answer: (B)` and the same with `GABARITO:`), `Ans: B` and `Ans. B`, and `Answer: True`, `Answer: False`, `GABARITO: CERTO` and `GABARITO: ERRADO` when the question has these options. A text that is not the one of the option enters with a warning.
- The import reads the metadata in English, from `SUBJECT` to `COMMENT STATUS`, with the values that the English interface shows.

### Changed

- The study day and the times follow the time zone of the browser, also when daylight saving time starts or ends inside the period. Before, everyone had the days of Brasília. The recorded answers did not change.
- The demo saved in the browser starts again with this version, because its sample questions changed.

### Fixed

- The period of the error notebook counted days in UTC.
- The formulas of the demo appear without raw markup, such as `V_C` and `e^(−t/τ)`.

## [1.2.2] - 2026-12-23

### Fixed

- The import recognizes the model that the screen shows in English. It accepts `QUESTION`, `OPTIONS`, `TRUE` and `FALSE`, `ANSWER KEY`, `ANSWER` and `CORRECT ANSWER`, `ANNULLED`, `COMMENT`, `EXPLANATION` and `SOLUTION`, `PASSAGE` and `BASE TEXT`, and `TEXT FOR QUESTIONS 1 TO 3`, also in the separate answer key and next to the figures of a DOCX. The Portuguese format did not change.
- A question written with the English terms, without `IDIOMA:`, enters as English.
- In the analytics chart, the dots of the dashed line have a solid outline.

### Security

- `es-toolkit`, which the chart library uses, goes from 1.50.0 to 1.54.0 ([GHSA-mc5p-3gj7-h877](https://github.com/advisories/GHSA-mc5p-3gj7-h877)).

[1.3.0]: https://github.com/gustavodias-hash/question-bank/compare/v1.2.2...v1.3.0
[1.2.2]: https://github.com/gustavodias-hash/question-bank/compare/v1.2.1...v1.2.2
