import { NextRequest, NextResponse } from "next/server";
import { getD1 } from "@/db";
import { ACCESS_LOG_LIMIT, normalizeCountry, type AccessEntry } from "@/lib/access-log";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = await getD1().prepare("SELECT id, accessed_at AS accessedAt, country, browser FROM access_log ORDER BY id DESC LIMIT ?").bind(ACCESS_LOG_LIMIT).all<AccessEntry>();
    return NextResponse.json({ entries: rows.results ?? [] }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    console.error("access_log_read_failed", error);
    return NextResponse.json({ error: "Não foi possível carregar o histórico de acessos." }, { status: 503 });
  }
}

/** Called by the Site gate after a Google sign-in; app/api has no POST for it, so a browser cannot reach it. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { country?: unknown; browser?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Registro de acesso inválido." }, { status: 400 });
  const browser = typeof body.browser === "string" ? body.browser.replace(/[\x00-\x1f\x7f]/g, "").slice(0, 60) || null : null;
  const db = getD1();
  // Retention: only the last 12 months are kept (docs/privacy.md). One batch, so one D1 query.
  await db.batch([
    db.prepare("INSERT INTO access_log (country, browser) VALUES (?, ?)").bind(normalizeCountry(body.country), browser),
    db.prepare("DELETE FROM access_log WHERE accessed_at < datetime('now', '-12 months')"),
  ]);
  return NextResponse.json({ ok: true }, { status: 201 });
}
