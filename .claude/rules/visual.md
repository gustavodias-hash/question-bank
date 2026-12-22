---
paths:
  - "components/**/*.{tsx,css}"
  - "app/**/*.{tsx,css}"
  - "site/auth.ts"
  - "site/page-theme.ts"
  - "site/privacy.ts"
  - "lib/reading-preferences.ts"
  - "lib/study-text.ts"
  - "lib/demo/media.ts"
  - "public/fonts/**"
  - "tests/*design*.test.ts"
  - "tests/helpers/design-theme.ts"
---

## Visual system ("Paper, Carbon & Slate")

- **Tokens** live in `app/globals.css` (`:root` and `.dark`, lowercase 6-digit hex, parsed by `tests/helpers/design-theme.ts`). Light: paper background `#f7f6f2`, white cards, text `#191a18`/`#5c5c56`. Dark: `#111211`/`#181a18`, text `#f0efea`/`#a0a098`. Semantics are desaturated inks (`--success`, `--warning`, `--error` with `-bg`/`-border`).
- **Roles are separate:** `--primary` (carbon `#1c1e1c`, light `#ecebe4` in dark) is only for actions. `--link` (slate `#2b455c` / `#88a8c4`) is for links, focus (`--ring`), the active sidebar item (`--sidebar-primary`) and chart series 2. Selection uses neutral surfaces with a full border; no one-sided accent bars. `--input` is the ≥3:1 control border; `--border` is decorative only.
- **Contrast is enforced by tests:** `tests/design-system.test.ts`, `design-contrast.test.ts` and the `*-design.test.ts` contrast cases require ≥4.5:1 for text/state pairs and ≥3:1 for controls, focus and semantic borders, in both themes. Change a token only together with those tests.
- **Typography is self-hosted** (no font CDN): Adobe Source Serif 4 (headings, statements, passages; `--font-editorial`), Source Sans 3 (UI; `--font-sans`) and Source Code Pro (code; `--font-mono`), as variable latin + latin-ext + greek WOFF2 subsets in `public/fonts/` with `@font-face` in `app/globals.css` (Portuguese accents are in the latin subset; Greek letters such as μ θ π Φ Ω in the greek one; math symbols such as √ ≤ ≈ ∞ → ⊥ ∥ use the system fallback, which renders cleanly). The reading preference (`lib/reading-preferences.ts`) defaults to the serif and points at those tokens. Reading text stops at `70ch`.
- **Code in question text:** statements, passages and comments render through `components/shared/study-text.tsx` (`lib/study-text.ts`), which turns fenced (```) and blank-line-separated 4-space-indented blocks into `<pre><code>` using React text nodes only (never HTML).
- **Login and theme:** `site/auth.ts` repeats the same tokens and fonts. `ThemeProvider` mirrors the next-themes choice into a `theme` cookie so `/auth/login` opens in the app's theme; without it the login follows `prefers-color-scheme`.
- **Charts:** Recharts writes inline tick fills, so axis colours go through the `tick` prop (`var(--muted-foreground)`), not CSS. Never put a percentage `max-width` on `.recharts-wrapper`/`.recharts-surface` (it collapses the chart to 0 px). Demo figures are dimmed in dark via `img[data-figure-paper]`.
