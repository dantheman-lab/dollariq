/**
 * Server-side clients for live price providers. Keys never reach the browser.
 *  - SerpApi Google Shopping: prices for one product across many retailers.
 *  - Kroger Public API: store-level grocery prices (Kroger family of stores).
 */

export type ProductOffer = {
  title: string;
  retailer: string;
  price: number;
  priceText: string;
  oldPrice: number | null;
  link: string | null;
  thumbnail: string | null;
  rating: number | null;
  reviews: number | null;
  delivery: string | null;
  condition: string | null;
};

export type GroceryOffer = {
  productId: string;
  name: string;
  brand: string | null;
  size: string | null;
  regular: number | null;
  promo: number | null;
  price: number | null; // effective (promo if present)
  image: string | null;
  url: string;
  byWeight: boolean; // true: price is per lb (loose produce, meat counter)
};

export type WalmartOffer = {
  productId: string;
  name: string;
  price: number;
  unitPrice: string | null; // e.g. "9.9 ¢/oz"
  image: string | null;
  url: string;
  sponsored: boolean;
};

export const serpConfigured = () => Boolean(process.env.SERPAPI_API_KEY);

// Same search within 24h is served from memory, so repeated checks don't use up the SerpApi quota.
const cache = new Map<string, { at: number; value: unknown }>();
const DAY = 24 * 60 * 60 * 1000;
async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < DAY) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return value;
}
export const krogerConfigured = () => Boolean(process.env.KROGER_CLIENT_ID && process.env.KROGER_CLIENT_SECRET);

/** Store APIs sometimes return HTML entities in product names ("Trimmed &amp; Ready"). */
export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

// ---------- SerpApi ----------
type SerpItem = {
  title?: string; source?: string; price?: string; extracted_price?: number; old_price?: string; extracted_old_price?: number;
  link?: string; product_link?: string; thumbnail?: string; rating?: number; reviews?: number; delivery?: string; second_hand_condition?: string;
};

export function searchProducts(q: string): Promise<ProductOffer[]> {
  return cached(`gshop:${q.toLowerCase()}`, () => searchProductsLive(q));
}

async function searchProductsLive(q: string): Promise<ProductOffer[]> {
  const params = new URLSearchParams({ engine: "google_shopping", q, gl: "us", hl: "en", api_key: process.env.SERPAPI_API_KEY! });
  const res = await fetch(`https://serpapi.com/search.json?${params}`, { cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    if (typeof body.error === "string" && /hasn't returned any results/i.test(body.error)) return [];
    throw new Error(body.error || `SerpApi error ${res.status}`);
  }
  const items: SerpItem[] = body.shopping_results ?? [];
  return items
    .filter((i) => typeof i.extracted_price === "number" && i.extracted_price > 0)
    .map((i) => ({
      title: decodeEntities(i.title ?? "Untitled"),
      retailer: i.source ?? "Unknown retailer",
      price: i.extracted_price!,
      priceText: i.price ?? `$${i.extracted_price}`,
      oldPrice: i.extracted_old_price ?? null,
      link: i.link ?? i.product_link ?? null,
      thumbnail: i.thumbnail ?? null,
      rating: i.rating ?? null,
      reviews: i.reviews ?? null,
      delivery: i.delivery ?? null,
      condition: i.second_hand_condition ?? null,
    }));
}

// ---------- Walmart (SerpApi engine=walmart) ----------
type WalmartItem = {
  us_item_id?: string; product_id?: string; title?: string; thumbnail?: string; out_of_stock?: boolean; sponsored?: boolean;
  primary_offer?: { offer_price?: number }; price_per_unit?: { amount?: string }; product_page_url?: string;
};

export function walmartProducts(q: string): Promise<WalmartOffer[]> {
  return cached(`walmart:${q.toLowerCase()}`, async () => {
    const params = new URLSearchParams({ engine: "walmart", query: q, api_key: process.env.SERPAPI_API_KEY! });
    const res = await fetch(`https://serpapi.com/search.json?${params}`, { cache: "no-store" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) {
      if (typeof body.error === "string" && /hasn't returned any results/i.test(body.error)) return [];
      throw new Error(body.error || `SerpApi error ${res.status}`);
    }
    const items: WalmartItem[] = body.organic_results ?? [];
    return items
      .filter((i) => !i.out_of_stock && typeof i.primary_offer?.offer_price === "number" && i.primary_offer.offer_price > 0 && i.product_page_url)
      .map((i) => ({
        productId: String(i.us_item_id ?? i.product_id ?? i.title),
        name: decodeEntities(i.title ?? "Walmart item"),
        price: i.primary_offer!.offer_price!,
        unitPrice: i.price_per_unit?.amount ?? null,
        image: i.thumbnail ?? null,
        url: i.product_page_url!,
        sponsored: Boolean(i.sponsored),
      }));
  });
}

// ---------- Kroger ----------
let krogerToken: { value: string; expires: number } | null = null;

async function krogerAuth(): Promise<string> {
  if (krogerToken && krogerToken.expires > Date.now() + 60_000) return krogerToken.value;
  const basic = Buffer.from(`${process.env.KROGER_CLIENT_ID}:${process.env.KROGER_CLIENT_SECRET}`).toString("base64");
  const res = await fetch("https://api.kroger.com/v1/connect/oauth2/token", {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials&scope=product.compact",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Kroger sign-in failed (${res.status}). Check KROGER_CLIENT_ID / KROGER_CLIENT_SECRET.`);
  const body = await res.json();
  krogerToken = { value: body.access_token, expires: Date.now() + body.expires_in * 1000 };
  return krogerToken.value;
}

async function krogerGet(path: string) {
  const res = await fetch(`https://api.kroger.com/v1${path}`, {
    headers: { Authorization: `Bearer ${await krogerAuth()}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Kroger API error ${res.status}`);
  return res.json();
}

export type KrogerStore = { locationId: string; name: string; chain: string; address: string };

export async function krogerStores(zip: string): Promise<KrogerStore[]> {
  const body = await krogerGet(`/locations?filter.zipCode.near=${encodeURIComponent(zip)}&filter.radiusInMiles=100&filter.limit=8`);
  return (body.data ?? []).map((l: { locationId: string; name: string; chain: string; address?: { addressLine1?: string; city?: string; state?: string; zipCode?: string } }) => ({
    locationId: l.locationId,
    name: l.name,
    chain: l.chain,
    address: [l.address?.addressLine1, l.address?.city, l.address?.state, l.address?.zipCode].filter(Boolean).join(", "),
  }));
}

type KrogerProduct = {
  productId: string; description: string; brand?: string; productPageURI?: string;
  items?: { size?: string; soldBy?: string; price?: { regular?: number; promo?: number } }[];
  images?: { perspective?: string; sizes?: { size?: string; url?: string }[] }[];
};

export async function krogerProducts(term: string, locationId: string): Promise<GroceryOffer[]> {
  const body = await krogerGet(
    `/products?filter.term=${encodeURIComponent(term)}&filter.locationId=${encodeURIComponent(locationId)}&filter.limit=20`,
  );
  return (body.data ?? []).map((p: KrogerProduct) => {
    const item = p.items?.[0];
    const regular = item?.price?.regular || null;
    const promo = item?.price?.promo && item.price.promo > 0 && regular && item.price.promo < regular ? item.price.promo : null;
    const front = p.images?.find((i) => i.perspective === "front") ?? p.images?.[0];
    const img = front?.sizes?.find((s) => s.size === "thumbnail") ?? front?.sizes?.find((s) => s.size === "small") ?? front?.sizes?.[0];
    return {
      productId: p.productId,
      name: decodeEntities(p.description),
      brand: p.brand ?? null,
      size: item?.size ?? null,
      regular,
      promo,
      price: promo ?? regular,
      image: img?.url ?? null,
      url: p.productPageURI ? `https://www.kroger.com${p.productPageURI}` : `https://www.kroger.com/p/item/${p.productId}`,
      byWeight: item?.soldBy === "WEIGHT",
    };
  });
}
