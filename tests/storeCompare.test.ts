import { describe, expect, it } from "vitest";
import { compareStores } from "../lib/storeCompare";
import type { GroceryItem } from "../lib/types";

const item = (name: string, qty: number, prices: Record<string, number>): GroceryItem => ({
  id: name, name, quantity: qty, unit_price: null, price_source: "manual", product_name: null, product_url: null, checked: false,
  store_prices: Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, { price: v, at: "2026-12-06" }])),
});

describe("compareStores", () => {
  it("totals each store, picks the cheapest complete store, and computes the mix", () => {
    const items = [item("Eggs", 2, { kroger: 3.49, walmart: 2.98 }), item("Milk", 1, { kroger: 3.29, walmart: 3.48 })];
    const c = compareStores(items, ["kroger", "walmart"]);
    expect(c.totals.kroger.total).toBe(10.27); // 6.98 + 3.29
    expect(c.totals.walmart.total).toBe(9.44); // 5.96 + 3.48
    expect(c.bestStore).toBe("walmart");
    expect(c.rows[0].cheapest).toBe("walmart");
    expect(c.rows[1].cheapest).toBe("kroger");
    expect(c.mix.total).toBe(9.25); // 5.96 + 3.29
    expect(c.mixSavings).toBe(0.19);
  });
  it("doesn't call a store cheapest when it's missing items", () => {
    const items = [item("Eggs", 1, { kroger: 3.49, walmart: 2.98 }), item("Coffee", 1, { kroger: 8.99 })];
    const c = compareStores(items, ["kroger", "walmart"]);
    expect(c.totals.walmart.complete).toBe(false);
    expect(c.bestStore).toBe("kroger");
    expect(c.mix.total).toBe(11.97);
  });
  it("handles an unpriced list", () => {
    const c = compareStores([item("Bread", 1, {})], ["kroger", "safeway"]);
    expect(c.bestStore).toBeNull();
    expect(c.mix.complete).toBe(false);
    expect(c.mixSavings).toBeNull();
  });
});

import { rankMatches, suspicious } from "../lib/storeCompare";

describe("rankMatches", () => {
  it("prefers fresh produce over a processed product with the same word", () => {
    const offers = [
      { name: "Mother Earth Products Freeze Dried Bananas, Quart Jar", price: 13.16 },
      { name: "Fresh Banana Fruit, Each", price: 0.27 },
    ];
    expect(rankMatches("Bananas", offers, 0.29)[0].price).toBe(0.27);
    expect(rankMatches("Bananas", offers, null)[0].price).toBe(0.27); // works without an estimate too
  });
  it("prefers results containing the item's words, then prices near the estimate", () => {
    const offers = [
      { name: "Great Value Gingerbread Ground Coffee, 12 oz", price: 6.38, sponsored: true },
      { name: "Folgers Classic Roast Ground Coffee, 12 oz", price: 7.48 },
      { name: "Coffee Mug, 12 oz", price: 4.0 },
    ];
    expect(rankMatches("Coffee, 12 oz", offers, 10.99)[0].name).toMatch(/Folgers/);
  });
  it("flags prices far from the estimate", () => {
    expect(suspicious(13.16, 0.29)).toBe(true);
    expect(suspicious(3.2, 3.79)).toBe(false);
    expect(suspicious(50, null)).toBe(false);
  });
});

import { compareStores as cmp, parseSize } from "../lib/storeCompare";

describe("size-aware matching and flagged prices", () => {
  it("reads sizes from list items and product titles", () => {
    expect(parseSize("Milk, 1 gallon")).toEqual({ n: 1, unit: "gal" });
    expect(parseSize("Simple Truth Whole Milk Half Gallon (1/2 gal)")).toEqual({ n: 0.5, unit: "gal" });
    expect(parseSize("Eggs, 1 dozen")).toEqual({ n: 12, unit: "ct" });
    expect(parseSize("Kroger Long Grain Rice (5 lb)")).toEqual({ n: 80, unit: "oz" });
  });
  it("prefers the size the list asks for", () => {
    const offers = [
      { name: "Simple Truth Organic Whole Milk Half Gallon (1/2 gal)", price: 4.39 },
      { name: "Kroger 2% Reduced Fat Milk (1 gal)", price: 3.59 },
    ];
    expect(rankMatches("Milk, 1 gallon", offers, 4.39)[0].name).toMatch(/1 gal\)/);
  });
  it("skips deli lunchmeat when the list asks for chicken breast", () => {
    const offers = [
      { name: "Oscar Mayer Deli Fresh Rotisserie Seasoned Chicken Breast Thin Sliced Lunchmeat (16 oz)", price: 7.49 },
      { name: "Kroger Boneless Skinless Chicken Breasts (2 lb)", price: 8.49 },
    ];
    expect(rankMatches("Chicken breast, 2 lb", offers, 8.99)[0].name).toMatch(/Boneless/);
  });
  it("leaves flagged matches out of store totals", () => {
    const items = [item("Bananas", 6, { kroger: 0.55, walmart: 64.59 })];
    items[0].store_prices!.walmart!.flag = true;
    const c = cmp(items, ["kroger", "walmart"]);
    expect(c.totals.walmart.priced).toBe(0);
    expect(c.bestStore).toBe("kroger");
  });
});

describe("counted items", () => {
  it("prefers single pieces over bags when the list counts pieces", () => {
    const offers = [
      { name: "Fresh Gala Apples, 3 lb Bag", price: 2.76 },
      { name: "Fresh Honeycrisp Apple, Each", price: 1.19 },
    ];
    expect(rankMatches("Apples", offers, null, true)[0].name).toMatch(/Each/);
    expect(rankMatches("Apples", offers, null, false)[0].name).toMatch(/Bag/);
  });
});
