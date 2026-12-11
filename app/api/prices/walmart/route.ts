import { serpConfigured, walmartProducts } from "@/lib/pricing";
import { json, requireUser } from "@/lib/serverAuth";

export async function GET(req: Request) {
  if (!(await requireUser(req))) return json({ error: "Sign in required" }, 401);
  if (!serpConfigured()) return json({ error: "Walmart prices need SERPAPI_API_KEY." }, 501);
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 80) return json({ error: "Enter 2–80 characters." }, 400);
  try {
    const offers = await walmartProducts(q);
    return json({ query: q, fetchedAt: new Date().toISOString(), source: "Walmart.com via SerpApi", offers });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Walmart lookup failed" }, 502);
  }
}
