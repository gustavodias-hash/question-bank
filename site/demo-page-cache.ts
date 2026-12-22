// The pages of the demo are the same for every visitor: the data lives in the browser. Rendering
// them is most of the CPU of a visit (the Free plan allows 10 ms per request), so each isolate keeps
// the HTML it rendered and only changes the CSP nonce.
//
// SECURITY: only an explicit demo session gets here; the owner's pages are never stored. The page is
// rendered from a rebuilt request that carries the language and nothing else from the visitor, so
// what is stored cannot contain anything personal.
import { localeFromCookieHeader } from "../lib/i18n/config.ts";
import { DEFAULT_LOCALE } from "../lib/i18n/default-locale.ts";
import { routes } from "../lib/routes.ts";
import { DEMO_SESSION_EMAIL, USER_EMAIL_HEADER, USER_ROLE_HEADER } from "./auth.ts";
import { CSP_HEADER, NONCE_HEADER } from "./security-headers.ts";

type Render = (request: Request) => Promise<Response> | Response;
/** Pages without a parameter; a fixed list also keeps the memory bounded (15 pages, 2 languages). */
const PAGES = new Set<string>(Object.values(routes).filter((path) => typeof path === "string"));

export function createDemoPageCache() {
  // The HTML cut at each place where the nonce goes. A new version starts with new isolates, so it never goes stale.
  const pages = new Map<string, { parts: string[]; headers: Array<[string, string]> }>();

  return async function demoPage(request: Request, render: Render): Promise<Response> {
    const url = new URL(request.url);
    const nonce = request.headers.get(NONCE_HEADER);
    const csp = request.headers.get(CSP_HEADER);
    // Client-side navigation asks for the RSC payload of the same address: that one is not a page.
    const plainPage = request.method === "GET" && !url.search && PAGES.has(url.pathname)
      && ![...request.headers.keys()].some((name) => name === "rsc" || name.startsWith("next-") || name.startsWith("x-vinext-"));
    if (request.headers.get(USER_ROLE_HEADER) !== "demo" || !plainPage || !nonce || !csp) return render(request);

    const locale = localeFromCookieHeader(request.headers.get("cookie")) ?? DEFAULT_LOCALE;
    const key = `${locale} ${url.pathname}`;
    const stored = pages.get(key);
    if (stored) return new Response(stored.parts.join(nonce), { status: 200, headers: stored.headers });

    const response = await render(new Request(url, { headers: {
      accept: "text/html", cookie: `locale=${locale}`,
      [USER_ROLE_HEADER]: "demo", [USER_EMAIL_HEADER]: DEMO_SESSION_EMAIL, [NONCE_HEADER]: nonce, [CSP_HEADER]: csp,
    } }));
    if (response.status !== 200 || !response.headers.get("content-type")?.startsWith("text/html") || response.headers.has("set-cookie")) return response;
    const html = await response.text();
    const headers = [...response.headers].filter(([name]) => name !== CSP_HEADER && name !== "content-length");
    pages.set(key, { parts: html.split(nonce), headers });
    return new Response(html, { status: 200, headers });
  };
}
