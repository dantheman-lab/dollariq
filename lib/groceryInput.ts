/**
 * Understand what someone types into the grocery list (pure, unit tested).
 *   "3 bananas"        → 3 × Bananas (counted, priced each)
 *   "bananas x3"       → 3 × Bananas
 *   "2 lb chicken"     → 1 × "Chicken, 2 lb" (a size, not a count)
 *   "a dozen eggs"     → 1 × "Eggs, 1 dozen"
 *   "white bread"      → 1 × White bread
 */
const UNIT = /^(lbs?|pounds?|oz|ounces?|gal|gallons?|qt|quarts?|pt|pints?|l|liters?|ml|kg|g|grams?|ct|count|pack|pk|dozen|dz|fl\s*oz)\b/i;
const WORD_NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };

export type ParsedItem = { name: string; quantity: number; counted: boolean };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function parseItemInput(raw: string): ParsedItem {
  let text = raw.trim().replace(/\s+/g, " ");
  let quantity = 1;
  let counted = false;

  // Trailing "x3" / "× 3"
  const trail = text.match(/^(.*?)\s*[x×]\s*(\d{1,2})$/i);
  if (trail) { text = trail[1]; quantity = Number(trail[2]); counted = true; }

  // Leading number (digits or a word like "three")
  const lead = text.match(/^(\d+(?:\.\d+)?|[a-z]+)\s+(.+)$/i);
  if (lead) {
    const n = /^\d/.test(lead[1]) ? Number(lead[1]) : WORD_NUM[lead[1].toLowerCase()];
    if (n !== undefined && Number.isFinite(n)) {
      const rest = lead[2];
      const unit = rest.match(UNIT);
      if (unit) {
        // "2 lb chicken" / "a dozen eggs": a size, so keep it in the name.
        const what = rest.slice(unit[0].length).replace(/^\s*(of\s+)?/i, "").trim();
        const size = `${/^dozen|dz$/i.test(unit[0]) ? n : lead[1].replace(/^(a|an)$/i, "1")} ${unit[0].toLowerCase()}`;
        if (what) text = `${cap(what)}, ${size}`;
      } else if (Number.isInteger(n) && n >= 1 && n <= 99 && !trail) {
        quantity = n; counted = true; text = rest;
      }
    }
  }
  return { name: cap(text).slice(0, 80), quantity: Math.max(1, Math.min(99, quantity)), counted };
}

/** Typical weight of one piece of produce sold by the pound, to estimate a per-item price. */
const AVG_LB: [RegExp, number][] = [
  [/banana/i, 0.4], [/apple/i, 0.45], [/orange|navel/i, 0.5], [/lemon|lime/i, 0.25], [/onion/i, 0.5],
  [/potato/i, 0.5], [/sweet potato|yam/i, 0.6], [/tomato/i, 0.3], [/bell pepper|pepper/i, 0.4], [/pear/i, 0.45],
  [/peach|nectarine/i, 0.35], [/mango/i, 0.75], [/cucumber/i, 0.5], [/zucchini/i, 0.45], [/carrot/i, 0.15], [/avocado/i, 0.4],
];
export function avgWeightLb(name: string): number | null {
  return AVG_LB.find(([re]) => re.test(name))?.[1] ?? null;
}

/** Price for one of the item: per-lb prices become an estimate for one piece when we know a typical weight. */
export function eachPrice(perLb: number, name: string): { price: number; lb: number } | null {
  const lb = avgWeightLb(name);
  return lb ? { price: Math.round(perLb * lb * 100) / 100, lb } : null;
}
