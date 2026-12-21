// Security headers for every response the Site Worker returns. Static files are
// served before the Worker runs, so their headers live in public/_headers.
// No Cloudflare or Next imports: the module also runs in node:test.

/** Request header that carries this response's CSP nonce to the app (app/layout.tsx). Always set by the gate. */
export const NONCE_HEADER = "x-nonce";
export const CSP_HEADER = "content-security-policy";

const BASE_HEADERS: Record<string, string> = {
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), usb=()",
  "cross-origin-opener-policy": "same-origin",
};

export function createNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
}

/**
 * Policy for one response. Only app pages get a nonce: vinext reads it from the
 * request's CSP header and stamps its inline scripts (RSC payload, bootstrap).
 * Anything else (login, redirects, JSON) needs no script at all.
 */
export function contentSecurityPolicy(nonce?: string): string {
  // React's development build rebuilds server stacks with eval(). Vite replaces
  // NODE_ENV at build time, so the production bundle has no such branch.
  const devEval = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  return [
    "default-src 'self'",
    `script-src ${nonce ? `'self' 'nonce-${nonce}'${devEval}` : "'none'"}`,
    // React style attributes, Radix, Sonner and Recharts write inline styles.
    "style-src 'self' 'unsafe-inline'",
    // blob: demo images and upload previews. data: figures extracted from DOCX.
    "img-src 'self' blob: data:",
    // data: the importer turns DOCX figures (data URLs) into files with fetch().
    "connect-src 'self' data:",
    "font-src 'self'",
    "worker-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
}

/** Adds the headers. A stricter value already set by the route (login referrer, media CSP) is kept. */
export function withSecurityHeaders(response: Response, nonce?: string): Response {
  // A WebSocket upgrade (dev HMR) cannot be rebuilt and has no document to protect.
  if (response.status === 101) return response;
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries({ ...BASE_HEADERS, [CSP_HEADER]: contentSecurityPolicy(nonce) })) {
    if (!secured.headers.has(name)) secured.headers.set(name, value);
  }
  return secured;
}
