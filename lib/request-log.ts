// One log line per request, shared by both Workers. Cloudflare's own invocation logs are off
// (observability in the two wrangler.jsonc) because they keep the visitor's IP and every header.

/** Path without identifiers or free text: numbers become ":id" and anything unusual ":other". */
export function logRoute(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean).slice(0, 6);
  return `/${segments.map((segment) => /^\d+$/.test(segment) ? ":id" : /^[a-z][a-z0-9-]{0,30}$/.test(segment) ? segment : ":other").join("/")}`;
}

/** Never the query string, the IP, the e-mail or the browser. `id` joins the Site's line to the API's. */
export function logRequest(entry: { worker: "site" | "api"; id: string; method: string; pathname: string; status: number; startedAt: number }): void {
  const { worker, id, method, pathname, status, startedAt } = entry;
  console.log({ event: "request", worker, id, method, route: logRoute(pathname), status, ms: Date.now() - startedAt });
}
