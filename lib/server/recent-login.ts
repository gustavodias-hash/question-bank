// Which owner requests need a sign-in from the last 15 minutes: the ones that
// erase data. Enforced by the Site proxy (lib/server/api-proxy.ts), the only way
// to the API Worker. Uses safe lists, so an unknown action asks for the sign-in.

/** Actions that erase nothing. Changing the subject or topic in bulk clears the levels below it. */
const SAFE_ACTIONS: Record<string, ReadonlySet<unknown>> = {
  "PATCH /api/questions/bulk": new Set(["status", "subtopic", "mark-review", "unmark-review"]),
  "PATCH /api/settings/entities": new Set([undefined, "update", "toggle"]),
};
const ALWAYS = new Set(["POST /api/maintenance", "POST /api/settings/entities/bulk"]);

function actionOf(body: ArrayBuffer | undefined): unknown {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(body));
    return parsed && typeof parsed === "object" ? (parsed as { action?: unknown }).action : null;
  } catch {
    return null;
  }
}

export function needsRecentLogin(method: string, pathname: string, body?: ArrayBuffer): boolean {
  if (method === "DELETE") return true;
  const operation = `${method} ${pathname}`;
  if (ALWAYS.has(operation)) return true;
  const safe = SAFE_ACTIONS[operation];
  if (safe) return !safe.has(actionOf(body));
  // Discarding an import deletes its staged questions; the other import actions are frequent and only add data.
  return /^PATCH \/api\/imports\/\d+$/.test(operation) && !["confirm", "apply-answer-key"].includes(String(actionOf(body)));
}
