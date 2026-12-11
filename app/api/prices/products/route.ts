import { searchProducts, serpConfigured } from "@/lib/pricing";
import { json, requireUser } from "@/lib/serverAuth";

export async function GET(req: Request) {
  if (!(await requireUser(req))) return json({ error: "Sign in required" }, 401);
  if (!serpConfigured()) return json({ error: "Live product prices aren't configured (SERPAPI_API_KEY)." }, 501);
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 120) return json({ error: "Enter 2–120 characters." }, 400);
  try {
    const offers = await searchProducts(q);
    return json({ query: q, fetchedAt: new Date().toISOString(), source: "Google Shopping via SerpApi", offers });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Price lookup failed" }, 502);
  }
}
