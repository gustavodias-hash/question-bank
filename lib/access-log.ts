// Sign-in history: what is stored about each owner sign-in. The Site reduces the
// request to these values before sending them, so the IP and the full user agent
// never reach the API Worker or D1.

export type AccessEntry = { id: number; accessedAt: string; country: string | null; browser: string | null };
export const ACCESS_LOG_LIMIT = 20;

/** ISO 3166-1 alpha-2, or Cloudflare's T1 (Tor). XX means unknown. */
export function normalizeCountry(value: unknown): string | null {
  return typeof value === "string" && /^[A-Z][A-Z0-9]$/.test(value) && value !== "XX" ? value : null;
}

// Order matters: Edge and Opera also say Chrome, and Chrome also says Safari.
const BROWSERS: Array<[string, RegExp]> = [
  ["Edge", /Edg(?:e|A|iOS)?\/(\d+)/], ["Opera", /OPR\/(\d+)/], ["Samsung Internet", /SamsungBrowser\/(\d+)/],
  ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/], ["Chrome", /(?:Chrome|CriOS)\/(\d+)/], ["Safari", /Version\/(\d+)[\d.]* (?:Mobile\/\w+ )?Safari/],
];
const SYSTEMS: Array<[string, RegExp]> = [
  ["iOS", /iPhone|iPad|iPod/], ["Android", /Android/], ["Windows", /Windows/], ["ChromeOS", /CrOS/], ["macOS", /Mac OS X/], ["Linux", /Linux/],
];

/** Short name such as "Chrome 143 · Windows"; null when neither part is recognised. */
export function browserName(userAgent: string | null): string | null {
  if (!userAgent) return null;
  let browser = "";
  for (const [name, pattern] of BROWSERS) {
    const version = pattern.exec(userAgent)?.[1];
    if (version) { browser = `${name} ${version}`; break; }
  }
  const system = SYSTEMS.find(([, pattern]) => pattern.test(userAgent))?.[0] ?? "";
  return [browser, system].filter(Boolean).join(" · ") || null;
}
