/**
 * Compare a grocery list across stores. Pure function (unit tested).
 * A store's total only counts items it has a price for; a store is "complete"
 * when every item is priced, and only complete stores can be called cheapest.
 */
import { fromCents, toCents } from "./finance";
import type { GroceryItem, StoreKey } from "./types";

export const STORES: { key: StoreKey; label: string; live: "kroger" | "walmart" | null; search: (q: string) => string }[] = [
  { key: "kroger", label: "Kroger family", live: "kroger", search: (q) => `https://www.kroger.com/search?query=${encodeURIComponent(q)}` },
  { key: "walmart", label: "Walmart", live: "walmart", search: (q) => `https://www.walmart.com/search?q=${encodeURIComponent(q)}` },
  { key: "safeway", label: "Safeway", live: null, search: (q) => `https://www.safeway.com/shop/search-results.html?q=${encodeURIComponent(q)}` },
  { key: "winco", label: "WinCo", live: null, search: (q) => `https://www.google.com/search?q=${encodeURIComponent(`WinCo Foods ${q} price`)}` },
];

export type StoreCell = { unit: number; line: number } | null;
export type StoreComparison = {
  rows: { item: GroceryItem; cells: Record<StoreKey, StoreCell>; cheapest: StoreKey | null }[];
  totals: Record<StoreKey, { total: number; priced: number; complete: boolean }>;
  bestStore: StoreKey | null; // cheapest among stores that priced every item
  mix: { total: number; complete: boolean }; // buy each item where it's cheapest
  mixSavings: number | null; // best single store − mix
};

export function compareStores(items: GroceryItem[], stores: StoreKey[]): StoreComparison {
  const totalsC = Object.fromEntries(stores.map((s) => [s, { cents: 0, priced: 0 }])) as Record<StoreKey, { cents: number; priced: number }>;
  let mixC = 0;
  let mixComplete = items.length > 0;
  const rows = items.map((item) => {
    const cells = {} as Record<StoreKey, StoreCell>;
    let cheapest: StoreKey | null = null;
    let cheapestC = Infinity;
    for (const s of stores) {
      const sp = item.store_prices?.[s];
      const p = sp && !sp.flag ? sp.price : undefined; // flagged matches don't count
      if (typeof p === "number" && p >= 0) {
        const lineC = toCents(p) * item.quantity;
        cells[s] = { unit: p, line: fromCents(lineC) };
        totalsC[s].cents += lineC;
        totalsC[s].priced += 1;
        if (lineC < cheapestC) { cheapestC = lineC; cheapest = s; }
      } else cells[s] = null;
    }
    if (cheapest) mixC += cheapestC;
    else mixComplete = false;
    return { item, cells, cheapest };
  });
  const totals = Object.fromEntries(
    stores.map((s) => [s, { total: fromCents(totalsC[s].cents), priced: totalsC[s].priced, complete: items.length > 0 && totalsC[s].priced === items.length }]),
  ) as StoreComparison["totals"];
  const complete = stores.filter((s) => totals[s].complete);
  const bestStore = complete.length ? complete.reduce((a, b) => (totals[b].total < totals[a].total ? b : a)) : null;
  const mix = { total: fromCents(mixC), complete: mixComplete };
  return {
    rows, totals, bestStore, mix,
    mixSavings: bestStore && mixComplete ? fromCents(toCents(totals[bestStore].total) - mixC) : null,
  };
}

/**
 * Pick the product that best matches a grocery-list item from a store's search results.
 * Search engines rank by popularity, so the first result for "Bananas" can be freeze-dried
 * bananas. Score each result by how many words of the item it contains, penalize processed
 * forms the item didn't ask for, and (when the user has a price estimate) prefer prices near it.
 */
const PROCESSED = ["freeze dried", "freeze-dried", "dried", "dehydrated", "chips", "powder", "powdered", "candy", "flavored", "baby food",
  "puree", "extract", "syrup", "snack", "bread", "pudding", "smoothie", "keto", "protein", "pods", "k-cup", "kcup", "gift", "pack of", "lunchmeat", "lunch meat", "deli", "sampler", "seasoning"];
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
const stem = (w: string) => w.replace(/(?<=(?:ss|x|ch|sh|o))es$/, "").replace(/(?<!s)s$/, ""); // apples→apple, tomatoes→tomato, glass stays

export type MatchCandidate = { name: string; price: number; sponsored?: boolean };

/** "1 gallon" → {n: 1, unit: "gal"}; "Eggs, 1 dozen" → {n: 12, unit: "ct"}; pounds become ounces so "2 lb" and "16 oz" compare. */
const UNITS: [RegExp, string, number][] = [
  [/^(gal|gallons?)$/, "gal", 1], [/^(lbs?|pounds?)$/, "oz", 16], [/^(oz|ounces?)$/, "oz", 1],
  [/^(dozen|dz)$/, "ct", 12], [/^(ct|count|pk|pack)$/, "ct", 1],
];
export function parseSize(text: string): { n: number; unit: string } | null {
  const t = text.toLowerCase().replace(/half\s*gallon|1\/2\s*gal(lon)?/g, "0.5 gal");
  const m = t.match(/(\d+(?:\.\d+)?)\s*-?\s*(gallons?|gal|lbs?|pounds?|oz|ounces?|dozen|dz|ct|count|pk|pack)\b/);
  if (m) {
    const u = UNITS.find(([re]) => re.test(m[2]))!;
    return { n: Number(m[1]) * u[2], unit: u[1] };
  }
  if (/\bgallon\b/.test(t)) return { n: 1, unit: "gal" }; // "Milk, Gallon"
  if (/\bdozen\b/.test(t)) return { n: 12, unit: "ct" };
  return null;
}

export function matchScore(item: string, c: MatchCandidate, estimate: number | null, rank: number, counted = false): number {
  const keys = words(item.replace(/,.*$/, "")).filter((w) => !/^\d/.test(w)).map(stem); // "Eggs, 1 dozen" → ["egg"]
  const title = c.name.toLowerCase();
  const titleWords = new Set(words(c.name).map(stem));
  const hits = keys.length ? keys.filter((k) => titleWords.has(k)).length / keys.length : 0;
  const asked = item.toLowerCase();
  const processed = PROCESSED.some((p) => title.includes(p) && !asked.includes(p)) ? 1 : 0;
  const priceGap = estimate && estimate > 0 ? Math.abs(Math.log(c.price / estimate)) : 0;
  // Same size as the list asks for (5 lb rice, 1 gallon milk) is a strong sign of the right product.
  const want = parseSize(item);
  const got = parseSize(c.name);
  const size = want && got && want.unit === got.unit ? (Math.abs(got.n - want.n) / want.n < 0.05 ? 1.5 : -1) : 0;
  // "3 apples": the list counts pieces, so prefer single items over bags and multi-packs.
  const single = counted ? (/\b(each|single|ea)\b/.test(title) ? 1.5 : /\bbag\b|\b\d+\s*(lb|lbs|ct|count|pk|pack)\b/.test(title) ? -1 : 0) : 0;
  return hits * 3 + size + single - processed * 2 - priceGap * 0.8 - (c.sponsored ? 0.5 : 0) - rank * 0.05;
}

/** Results sorted best match first (only the first 12 are considered). */
export function rankMatches<T extends MatchCandidate>(item: string, offers: T[], estimate: number | null, counted = false): T[] {
  return offers.slice(0, 12)
    .map((o, i) => ({ o, s: matchScore(item, o, estimate, i, counted) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.o);
}

/** A live price far from a reference (the user's estimate, or another store's price) is probably a different product. */
export function suspicious(price: number, reference: number | null | undefined): boolean {
  return Boolean(reference && reference > 0 && (price > reference * 2.5 || price < reference * 0.3));
}
