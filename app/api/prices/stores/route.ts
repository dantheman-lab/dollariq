import { krogerConfigured, krogerStores } from "@/lib/pricing";
import { json, requireUser } from "@/lib/serverAuth";

export async function GET(req: Request) {
  if (!(await requireUser(req))) return json({ error: "Sign in required" }, 401);
  if (!krogerConfigured()) return json({ error: "Kroger API not configured." }, 501);
  const zip = new URL(req.url).searchParams.get("zip")?.trim() ?? "";
  if (!/^\d{5}$/.test(zip)) return json({ error: "Enter a 5-digit ZIP code." }, 400);
  try {
    return json({ stores: await krogerStores(zip) });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Store lookup failed" }, 502);
  }
}
