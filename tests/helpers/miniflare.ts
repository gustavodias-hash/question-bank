import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
// The Miniflare copy that Wrangler ships, so tests run on the same workerd as `wrangler dev`.
const { Miniflare, convertV4MiniflareOptions } = createRequire(require.resolve("wrangler"))("miniflare");

/** Flat, single-Worker options (the Miniflare 4 shape), converted to the `workers` array Miniflare 5 requires. */
export type LocalWorkerOptions = Record<string, unknown>;

export function localWorkerOptions(options: LocalWorkerOptions) {
  return convertV4MiniflareOptions(options);
}

export function createMiniflare(options: LocalWorkerOptions) {
  return new Miniflare(localWorkerOptions(options));
}
