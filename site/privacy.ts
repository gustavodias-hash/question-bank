import { intlLocale, type Locale } from "../lib/i18n/config.ts";
import { loginMessages } from "../lib/i18n/login.ts";
import { PRIVACY_CONTACT, PRIVACY_UPDATED, privacyMessages } from "../lib/i18n/privacy.ts";
import { PAGE_THEME_CSS, escapeHtml } from "./page-theme.ts";

export const PRIVACY_PATH = "/privacy";

/** Public page, written by the gate: no script, no session and no request to the app or the API. */
export function privacyPage(locale: Locale, theme: "light" | "dark" | null, cookies: string[] = []): Response {
  const text = privacyMessages[locale];
  const other: Locale = locale === "en" ? "pt-BR" : "en";
  const updated = new Date(`${PRIVACY_UPDATED}T00:00:00Z`).toLocaleDateString(intlLocale(locale), { dateStyle: "long", timeZone: "UTC" });
  const html = `<!DOCTYPE html>
<html lang="${locale}"${theme ? ` data-theme="${theme}"` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(text.title)} · ${escapeHtml(loginMessages[locale].appName)}</title>
<link rel="icon" href="/favicon.svg">
<style>
${PAGE_THEME_CSS}
*{box-sizing:border-box}body{margin:0;padding:32px 20px 48px;background:var(--bg);color:var(--text);font:16px/1.6 "Source Sans 3",system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:70ch;margin:0 auto}h1,h2{font-family:"Source Serif 4",Georgia,serif;font-weight:600;line-height:1.25;text-wrap:balance}h1{font-size:30px;margin:16px 0 8px}h2{font-size:20px;margin:32px 0 8px}
p{margin:0 0 12px}ul{margin:0;padding-left:20px}li{margin-bottom:8px}a{color:var(--accent);text-underline-offset:3px;overflow-wrap:anywhere}a:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
nav{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 16px}nav a{display:inline-flex;align-items:center;min-height:44px}footer{margin-top:32px;padding-top:16px;border-top:1px solid var(--line)}footer p{color:var(--muted)}
</style>
</head>
<body>
<main>
<nav><a href="/">${escapeHtml(text.back)}</a><a href="${PRIVACY_PATH}?lang=${other}" lang="${other}" hreflang="${other}" aria-label="${escapeHtml(text.switchLanguageLabel)}">${escapeHtml(text.switchLanguage)}</a></nav>
<h1>${escapeHtml(text.title)}</h1>
<p>${escapeHtml(text.intro)}</p>
${text.sections.map((section) => `<h2>${escapeHtml(section.title)}</h2>\n<ul>${section.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`).join("\n")}
<footer>
<p>${escapeHtml(text.controller)} ${escapeHtml(text.contact)} <a href="mailto:${PRIVACY_CONTACT}">${PRIVACY_CONTACT}</a></p>
<p>${escapeHtml(text.updated)} <time datetime="${PRIVACY_UPDATED}">${escapeHtml(updated)}</time></p>
</footer>
</main>
</body>
</html>`;
  const headers = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-frame-options": "DENY" });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(html, { status: 200, headers });
}
