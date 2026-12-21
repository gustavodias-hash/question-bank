import { browserName, normalizeCountry } from "../lib/access-log.ts";

export type AccessLogEnv = {
  API?: { fetch(url: string, init: RequestInit): Promise<Response> };
  BANCO_QUESTOES_API_SECRET?: string;
  BANCO_QUESTOES_API_URL?: string;
};

/**
 * Sends one owner sign-in to the API Worker: the country and a short browser
 * name, never the IP. Local development (loopback API URL) records nothing.
 * Never throws: the sign-in is already done when this runs.
 */
export async function recordAccess(request: Request, env: AccessLogEnv): Promise<void> {
  if (!env.API || !env.BANCO_QUESTOES_API_SECRET || env.BANCO_QUESTOES_API_URL) return;
  const { country } = (request as Request & { cf?: { country?: unknown } }).cf ?? {};
  try {
    const response = await env.API.fetch("https://banco-questoes-api.internal/v1/access-log", {
      method: "POST",
      headers: { authorization: `Bearer ${env.BANCO_QUESTOES_API_SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ country: normalizeCountry(country), browser: browserName(request.headers.get("user-agent")) }),
    });
    if (!response.ok) console.error("access_log_failed", { status: response.status });
  } catch (error) {
    console.error("access_log_failed", { error: error instanceof Error ? error.name : "unknown" });
  }
}
