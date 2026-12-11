import { krogerConfigured, krogerProducts } from "@/lib/pricing";
import { json, requireUser } from "@/lib/serverAuth";

export async function GET(req: Request) {
  if (!(await requireUser(req))) return json({ error: "Sign in required" }, 401);
  if (!krogerConfigured()) return json({ error: "Live grocery prices aren't configured (KROGER_CLIENT_ID / SECRET)." }, 501);
  const params = new URL(req.url).searchParams;
  const q = params.get("q")?.trim() ?? "";
  const locationId = params.get("locationId")?.trim() ?? "";
  if (q.length < 2 || q.length > 80) return json({ error: "Enter 2–80 characters." }, 400);
  if (!/^[A-Za-z0-9]{1,20}$/.test(locationId)) return json({ error: "Choose a store first." }, 400);
  try {
    const offers = await krogerProducts(q, locationId);
    return json({ query: q, fetchedAt: new Date().toISOString(), source: "Kroger Public API", offers });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Price lookup failed" }, 502);
  }
}
