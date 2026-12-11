import { krogerConfigured, serpConfigured } from "@/lib/pricing";
import { json } from "@/lib/serverAuth";

export async function GET() {
  return json({ products: serpConfigured(), walmart: serpConfigured(), groceries: krogerConfigured() });
}
