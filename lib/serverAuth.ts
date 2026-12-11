/**
 * Returns the signed-in user's id from the request's Bearer token, or null. Server-side only.
 * Asks Supabase Auth directly (GET /auth/v1/user), which validates the token and returns its user.
 * (supabase-js's getUser(token) on a session-less server client started failing with
 * "Auth session missing", which silently broke every live-price request.)
 */
export async function requireUser(req: Request): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!url || !key || !token) return null;
  try {
    const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string };
    return user.id ?? null;
  } catch {
    return null;
  }
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
