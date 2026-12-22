// Colours and fonts of the pages the gate writes itself (login and privacy).
export const PAGE_THEME_CSS = `/* Same values and self-hosted fonts as app/globals.css (Paper, Carbon & Slate). */
@font-face{font-family:"Source Serif 4";font-style:normal;font-weight:400 600;font-display:swap;src:url("/fonts/source-serif-4-latin.woff2") format("woff2");unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
@font-face{font-family:"Source Serif 4";font-style:italic;font-weight:400 600;font-display:swap;src:url("/fonts/source-serif-4-italic-latin.woff2") format("woff2");unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
@font-face{font-family:"Source Sans 3";font-style:normal;font-weight:400 600;font-display:swap;src:url("/fonts/source-sans-3-latin.woff2") format("woff2");unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
:root{color-scheme:light;--bg:#f7f6f2;--card:#ffffff;--text:#191a18;--muted:#5c5c56;--brand:#1c1e1c;--brand-text:#fafaf7;--accent:#2b455c;--line:#e2dfd7;--control:#7d7a71;--error-bg:#fcf0f0;--error:#a13232;--notice-bg:#ebeff2}
:root[data-theme="dark"]{color-scheme:dark;--bg:#111211;--card:#181a18;--text:#f0efea;--muted:#a0a098;--brand:#ecebe4;--brand-text:#151614;--accent:#88a8c4;--line:#2b2d29;--control:#7a7b73;--error-bg:#2b1717;--error:#e58080;--notice-bg:#1a232b}
@media (prefers-color-scheme:dark){:root:not([data-theme]){color-scheme:dark;--bg:#111211;--card:#181a18;--text:#f0efea;--muted:#a0a098;--brand:#ecebe4;--brand-text:#151614;--accent:#88a8c4;--line:#2b2d29;--control:#7a7b73;--error-bg:#2b1717;--error:#e58080;--notice-bg:#1a232b}}`;

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}
