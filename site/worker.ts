// Site Worker entry: the auth gate runs before vinext for every request that
// reaches the Worker (static assets are served earlier by Workers Assets).
import vinext from "vinext/server/fetch-handler";
import { gateRequest, type AuthEnv } from "./auth";
import { createDemoPageCache } from "./demo-page-cache";
import { logRequest } from "../lib/request-log";
import { recordAccess, type AccessLogEnv } from "./access-log";

const demoPage = createDemoPageCache();

const siteWorker = {
  async fetch(request: Request, env: AuthEnv & AccessLogEnv, ctx: ExecutionContext): Promise<Response> {
    const startedAt = Date.now();
    const response = await gateRequest(request, env, (gated) => demoPage(gated, (page) => vinext.fetch(page, env, ctx)), {
      // Runs after the answer is sent: a slow or failing log never delays or blocks the sign-in.
      onOwnerLogin: (login) => ctx.waitUntil(recordAccess(login, env)),
    });
    logRequest({ worker: "site", id: request.headers.get("cf-ray") ?? "local", method: request.method, pathname: new URL(request.url).pathname, status: response.status, startedAt });
    return response;
  },
};

export default siteWorker;
