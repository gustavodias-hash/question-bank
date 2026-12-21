// fetch for requests that erase data. When the server wants a recent sign-in it
// answers 401 REAUTH_REQUIRED; this announces it to ReauthDialog (mounted once in
// the shell) and returns the response, so each caller still handles its own error.

export const REAUTH_EVENT = "bank-reauth-required";
export type ReauthDetail = { loginUrl: string };

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status === 401) {
    const payload = await response.clone().json().catch(() => null) as { code?: string; loginUrl?: string } | null;
    if (payload?.code === "REAUTH_REQUIRED" && payload.loginUrl?.startsWith("/auth/")) {
      window.dispatchEvent(new window.CustomEvent<ReauthDetail>(REAUTH_EVENT, { detail: { loginUrl: payload.loginUrl } }));
    }
  }
  return response;
}
