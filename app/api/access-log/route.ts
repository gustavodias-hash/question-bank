import { proxyDomainRequest } from "@/lib/server/api-proxy";

export const dynamic = "force-dynamic";

// Read only: the Site gate writes this log itself (site/access-log.ts).
export async function GET(request: Request) { return proxyDomainRequest(request); }
