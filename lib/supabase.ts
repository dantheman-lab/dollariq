import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** True once the Supabase URL and anon key are set. */
export const supabaseConfigured = Boolean(url && key && !url.includes("your-project-ref"));

let client: SupabaseClient | null = null;

/** Browser Supabase client. The session is kept in localStorage. */
export function getSupabase(): SupabaseClient {
  if (!url || !key) throw new Error("Supabase is not configured. See .env.example.");
  client ??= createClient(url, key);
  return client;
}

/** fetch() for our own API routes, with the user's access token attached. */
export async function authedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const sb = getSupabase();
  const send = (token?: string) => {
    const headers = new Headers(init.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };
  const { data } = await sb.auth.getSession();
  let res = await send(data.session?.access_token);
  if (res.status === 401 && data.session) {
    // The token may have been revoked or expired: refresh once and retry.
    const { data: fresh } = await sb.auth.refreshSession();
    if (fresh.session) res = await send(fresh.session.access_token);
    if (res.status === 401) {
      // The session is gone (e.g. signed out elsewhere): sign out here so the app asks to sign in again.
      await sb.auth.signOut({ scope: "local" });
      return new Response(JSON.stringify({ error: "Your session expired. Please sign in again." }), { status: 401, headers: { "Content-Type": "application/json" } });
    }
  }
  return res;
}
