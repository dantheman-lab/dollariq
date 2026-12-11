"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { IconCart, IconExternal, IconPlus, IconSearch, IconTag, IconTrash } from "@/components/Icons";
import TransactionForm from "@/components/TransactionForm";
import { Callout, Modal, MoneyInput, Progress, Spinner, useToast } from "@/components/ui";
import { useData } from "@/lib/data";
import { fromCents, round2, toCents } from "@/lib/finance";
import { money, parseAmount } from "@/lib/format";
import type { GroceryOffer, ProductOffer, WalmartOffer } from "@/lib/pricing";
import { authedFetch } from "@/lib/supabase";
import { useFinance } from "@/lib/useFinance";
import type { GroceryItem, StoreKey } from "@/lib/types";
import { compareStores, rankMatches, STORES, suspicious } from "@/lib/storeCompare";
import { eachPrice, parseItemInput } from "@/lib/groceryInput";

type Status = { products: boolean; walmart: boolean; groceries: boolean } | null;

const RETAILERS = [
  { name: "Amazon", url: (q: string) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}` },
  { name: "Walmart", url: (q: string) => `https://www.walmart.com/search?q=${encodeURIComponent(q)}` },
  { name: "Target", url: (q: string) => `https://www.target.com/s?searchTerm=${encodeURIComponent(q)}` },
  { name: "Best Buy", url: (q: string) => `https://www.bestbuy.com/site/searchpage.jsp?st=${encodeURIComponent(q)}` },
  { name: "Costco", url: (q: string) => `https://www.costco.com/CatalogSearch?keyword=${encodeURIComponent(q)}` },
  { name: "eBay", url: (q: string) => `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}` },
  { name: "Google Shopping", url: (q: string) => `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(q)}` },
];

export default function ShoppingPage() {
  return (
    <Suspense fallback={null}>
      <ShoppingInner />
    </Suspense>
  );
}

function ShoppingInner() {
  const params = useSearchParams();
  const router = useRouter();
  const initialQ = params.get("q") ?? "";
  // Both tools are equal: the URL picks one, otherwise the one you used last (grocery list the first time).
  const [remembered, setRemembered] = useState<"compare" | "grocery">("grocery");
  useEffect(() => { if (localStorage.getItem("dollariq-shop-tab") === "compare") setRemembered("compare"); }, []);
  const urlTab = params.get("tab");
  const tab: "compare" | "grocery" = urlTab === "grocery" || urlTab === "compare" ? urlTab : initialQ ? "compare" : remembered;
  const [status, setStatus] = useState<Status>(null);
  const setTab = (t: "compare" | "grocery") => { localStorage.setItem("dollariq-shop-tab", t); setRemembered(t); router.replace(`/shopping?tab=${t}`); };

  useEffect(() => {
    fetch("/api/prices/status").then((r) => r.json()).then(setStatus).catch(() => setStatus({ products: false, walmart: false, groceries: false }));
  }, []);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Smart Shopping</h1>
          <p>Compare prices before you buy and keep your grocery list inside your budget.</p>
        </div>
      </div>
      <div className="shop-switch" role="tablist" aria-label="Smart Shopping tools">
        {([
          { key: "grocery", icon: <IconCart width={20} />, title: "Grocery list", text: "Plan this week's groceries, pick products, and see which store is cheapest.",
            live: status ? [status.walmart && "Walmart", status.groceries && "Kroger"].filter(Boolean).join(" + ") : "" },
          { key: "compare", icon: <IconTag width={20} />, title: "Compare prices", text: "Thinking about a bigger purchase? Compare it across retailers first.",
            live: status?.products ? "Google Shopping" : "" },
        ] as const).map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={`shop-tile ${tab === t.key ? "on" : ""}`} onClick={() => setTab(t.key)}>
            <span className="shop-tile-icon">{t.icon}</span>
            <span style={{ minWidth: 0 }}>
              <span className="shop-tile-title">{t.title}</span>
              <span className="shop-tile-text">{t.text}</span>
              {t.live && <span className="pill good" style={{ marginTop: 6 }}>Live · {t.live}</span>}
            </span>
          </button>
        ))}
      </div>
      {tab === "compare" ? <Compare live={status?.products ?? false} checking={status === null} initialQ={initialQ} /> : <Grocery live={status?.groceries ?? false} walmartLive={status?.walmart ?? false} />}
    </>
  );
}

// =============== Compare prices ===============

type Manual = { id: number; retailer: string; price: string; link: string };

function Compare({ live, checking, initialQ }: { live: boolean; checking: boolean; initialQ: string }) {
  const [q, setQ] = useState("");
  const [searched, setSearched] = useState("");
  const [offers, setOffers] = useState<ProductOffer[] | null>(null);
  const [meta, setMeta] = useState<{ fetchedAt: string; source: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newOnly, setNewOnly] = useState(true);
  const [manual, setManual] = useState<Manual[]>([]);

  useEffect(() => {
    if (initialQ && !checking) { setQ(initialQ); run(initialQ); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQ, checking]);

  async function run(query: string) {
    const term = query.trim();
    if (term.length < 2) return setError("Type at least 2 characters.");
    setError(null);
    setSearched(term);
    setManual([]);
    if (!live) { setOffers(null); return; }
    setBusy(true);
    try {
      const res = await authedFetch(`/api/prices/products?q=${encodeURIComponent(term)}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Search failed");
      setOffers(body.offers);
      setMeta({ fetchedAt: body.fetchedAt, source: body.source });
    } catch (e) {
      setOffers(null);
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setBusy(false);
    }
  }

  // "Retail stores only": hide used listings and resale marketplaces (Whatnot, Poshmark, eBay…),
  // whose prices are often used, auctions or a different item, not a new one from a store.
  const shown = useMemo(() => (offers ?? []).filter((o) => !newOnly || (!o.condition && !isResale(o.retailer))).sort((a, b) => a.price - b.price), [offers, newOnly]);
  // Prices far below the typical one are usually accessories, parts or knockoffs: shown with a warning, not counted.
  const typical = useMemo(() => priceStats(shown.map((o) => o.price))?.median ?? 0, [shown]);
  const lowOutlier = (p: number) => typical > 0 && p < typical * 0.4;
  const stats = useMemo(() => priceStats(shown.filter((o) => !lowOutlier(o.price)).map((o) => o.price)), [shown, typical]); // eslint-disable-line react-hooks/exhaustive-deps
  const firstReal = shown.findIndex((o) => !lowOutlier(o.price));
  const manualPrices = manual.map((m) => parseAmount(m.price)).filter((p) => Number.isFinite(p) && p > 0);
  const manualStats = priceStats(manualPrices);

  return (
    <div className="stack">
      <form className="card" data-tour="compare" onSubmit={(e) => { e.preventDefault(); run(q); }}>
        <div className="row" style={{ gap: 10 }}>
          <div style={{ position: "relative", flex: 1 }}>
            <IconSearch width={18} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--ink-3)" }} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a product, e.g. AirPods Pro 2, Instant Pot Duo 6qt" style={{ paddingLeft: 38 }} maxLength={120} />
          </div>
          <button className="primary" type="submit" disabled={busy}>{busy ? "Searching…" : "Compare"}</button>
        </div>
        <div className="row wrap mt-12 small">
          {checking ? <span className="muted">Checking price sources…</span> : live
            ? <span className="pill good">Live prices on · Google Shopping via SerpApi</span>
            : <span className="pill warn">Live prices not configured</span>}
          <span className="muted">Tip: be specific (brand + model) so you compare the same item.</span>
        </div>
        {error && <div className="form-error mt-12">{error}</div>}
      </form>

      {!checking && !live && (
        <Callout kind="info" title="Why you won't see made-up prices here">
          Live price comparison needs a price-data provider key (SerpApi&apos;s Google Shopping API) that isn&apos;t set up on this deployment. Rather than show
          estimates as real prices, DollarIQ gives you one-click searches at major retailers and a calculator for the prices you find.
        </Callout>
      )}

      {searched && live && offers && (
        <div className="grid g-main">
          <div className="card">
            <div className="card-head">
              <h2>{shown.length} offers for &ldquo;{searched}&rdquo;</h2>
              <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={newOnly} onChange={(e) => setNewOnly(e.target.checked)} /> Retail stores only</label>
            </div>
            {shown.length === 0 ? <p className="muted">No priced results. Try a different search.</p> : (
              <div className="list">
                {shown.slice(0, 25).map((o, i) => (
                  <div key={i} className={`product ${i === firstReal ? "best" : ""}`}>
                    {o.thumbnail ? <img src={o.thumbnail} alt="" loading="lazy" /> : <div className="ph" />}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{o.title}</div>
                      <div className="small muted row wrap" style={{ gap: 6, marginTop: 3 }}>
                        <strong style={{ color: "var(--ink-2)" }}>{o.retailer}</strong>
                        {o.rating && <span>★ {o.rating}{o.reviews ? ` (${o.reviews.toLocaleString()})` : ""}</span>}
                        {o.delivery && <span>· {o.delivery}</span>}
                        {o.condition && <span className="pill warn">{o.condition}</span>}
                        {!o.condition && isResale(o.retailer) && <span className="pill warn">Resale marketplace</span>}
                        {lowOutlier(o.price) && <span className="pill warn" title="Much lower than the typical price. May be used, a part or accessory, or a different item. Not counted in savings.">Unusually low</span>}
                        {i === firstReal && <span className="pill good">Lowest price</span>}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div className="price">{money(o.price)}</div>
                      {o.oldPrice && o.oldPrice > o.price && <div className="tiny muted" style={{ textDecoration: "line-through" }}>{money(o.oldPrice)}</div>}
                      {o.link && <a className="small row" style={{ gap: 4, justifyContent: "flex-end" }} href={o.link} target="_blank" rel="noopener noreferrer">View <IconExternal width={12} /></a>}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {meta && <p className="tiny muted mt-12">Source: {meta.source}, fetched {new Date(meta.fetchedAt).toLocaleString()}. Prices are as listed by each retailer and may exclude tax and shipping, change at any time, or refer to similar (not identical) products.</p>}
          </div>
          <SavingsCard stats={stats} name={searched} />
        </div>
      )}

      {searched && (
        <div className="grid g-main">
          <div className="card">
            <h2>{live ? "Check other stores yourself" : `Search "${searched}" at retailers`}</h2>
            <p className="small muted mt-8">Opens the retailer&apos;s own search in a new tab. Add the prices you find below to compare them.</p>
            <div className="row wrap mt-12" style={{ gap: 8 }}>
              {RETAILERS.map((r) => (
                <a key={r.name} className="btn sm" href={r.url(searched)} target="_blank" rel="noopener noreferrer">{r.name} <IconExternal width={12} /></a>
              ))}
            </div>
            <h3 className="mt-24">Prices you found</h3>
            <div className="stack mt-12" style={{ gap: 8 }}>
              {manual.map((m) => (
                <div key={m.id} className="row" style={{ gap: 8 }}>
                  <select value={m.retailer} onChange={(e) => setManual(manual.map((x) => x.id === m.id ? { ...x, retailer: e.target.value } : x))} style={{ maxWidth: 170 }} aria-label="Retailer">
                    {[...RETAILERS.map((r) => r.name).filter((n) => n !== "Google Shopping"), "Other"].map((n) => <option key={n}>{n}</option>)}
                  </select>
                  <div style={{ width: 140 }}><MoneyInput value={m.price} onChange={(v) => setManual(manual.map((x) => x.id === m.id ? { ...x, price: v } : x))} /></div>
                  {parseAmount(m.price) > 0 && parseAmount(m.price) === manualStats?.min && manualPrices.length > 1 && <span className="pill good">Lowest</span>}
                  <button className="icon-btn" aria-label="Remove" onClick={() => setManual(manual.filter((x) => x.id !== m.id))} style={{ marginLeft: "auto" }}><IconTrash /></button>
                </div>
              ))}
              <button className="sm" style={{ alignSelf: "flex-start" }} onClick={() => setManual([...manual, { id: Date.now(), retailer: RETAILERS[manual.length % 6].name, price: "", link: "" }])}>
                <IconPlus width={14} /> Add a price
              </button>
            </div>
            <p className="tiny muted mt-12">These are your own entries and aren&apos;t saved or shared.</p>
          </div>
          {manualStats && manualPrices.length >= 2 ? <SavingsCard stats={manualStats} name={searched} mine /> : (
            <div className="card"><h2>Potential savings</h2><p className="small muted mt-8">Add at least two prices to see how much you&apos;d save by choosing the cheapest.</p></div>
          )}
        </div>
      )}

      {!searched && (
        <div className="grid g-3">
          {[
            ["Compare the exact model", "Search by brand and model number so every price is for the same item."],
            ["Count the full cost", "Shipping, tax, and membership fees (Costco, Sam's) change which deal is really cheapest."],
            ["Then check if it fits", "Use Can I Buy This? with the lowest price to see the impact on your budget and goals."],
          ].map(([t, d]) => <div key={t} className="card"><h3>{t}</h3><p className="small muted mt-8">{d}</p></div>)}
        </div>
      )}
    </div>
  );
}

const RESALE = ["whatnot", "poshmark", "mercari", "ebay", "depop", "offerup", "facebook", "thredup", "swappa", "letgo", "craigslist", "grailed", "kidizen", "vinted"];
function isResale(retailer: string) {
  const r = retailer.toLowerCase();
  return RESALE.some((m) => r.includes(m));
}

function priceStats(prices: number[]) {
  if (prices.length === 0) return null;
  const s = [...prices].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid] : round2((s[mid - 1] + s[mid]) / 2);
  return { min: s[0], max: s[s.length - 1], median, count: s.length };
}

function SavingsCard({ stats, name, mine }: { stats: ReturnType<typeof priceStats>; name: string; mine?: boolean }) {
  if (!stats) return <div className="card"><h2>Potential savings</h2><p className="muted small mt-8">No prices to compare.</p></div>;
  const vsMax = fromCents(toCents(stats.max) - toCents(stats.min));
  const vsMedian = fromCents(toCents(stats.median) - toCents(stats.min));
  return (
    <div className="card" style={{ alignSelf: "start" }}>
      <h2>Potential savings{mine ? " (your prices)" : ""}</h2>
      <div className="stat-value good-text mt-12">{money(mine ? vsMax : vsMedian)}</div>
      <div className="small muted">{mine ? `buying at the lowest vs. highest of ${stats.count} prices` : `buying at the lowest vs. the typical price across ${stats.count} offers`}</div>
      <div className="list mt-12 small">
        <div className="list-row"><span style={{ flex: 1 }}>Lowest</span><strong>{money(stats.min)}</strong></div>
        <div className="list-row"><span style={{ flex: 1 }}>Typical (median)</span><strong>{money(stats.median)}</strong></div>
        <div className="list-row"><span style={{ flex: 1 }}>Highest</span><strong>{money(stats.max)}</strong></div>
        <div className="list-row"><span style={{ flex: 1 }}>{mine ? "Saved vs. typical" : "Lowest vs. highest"}</span><strong className="good-text">{money(mine ? vsMedian : vsMax)}</strong></div>
      </div>
      <Link className="btn primary mt-16" style={{ width: "100%" }} href={`/evaluate?name=${encodeURIComponent(name)}&cost=${stats.min}`}>Can I afford it at {money(stats.min)}?</Link>
    </div>
  );
}

// =============== Grocery list ===============

function Grocery({ live, walmartLive }: { live: boolean; walmartLive: boolean }) {
  const { grocery_items: items, profile, create, update, remove, saveProfile } = useData();
  const f = useFinance();
  const toast = useToast();
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState("");
  const [budgetInput, setBudgetInput] = useState(profile?.grocery_trip_budget != null ? String(profile.grocery_trip_budget) : "");
  const [finding, setFinding] = useState<GroceryItem | null>(null);
  const [storePicker, setStorePicker] = useState(false);
  const [logging, setLogging] = useState<number | null>(null);
  const [pricing, setPricing] = useState<{ done: number; total: number } | null>(null);
  const [swaps, setSwaps] = useState<{ itemId: string; itemName: string; qty: number; current: GroceryOffer; cheaper: GroceryOffer }[]>([]);

  /**
   * Compare stores: for every unchecked item, look up Kroger (at the chosen store) and Walmart.com,
   * save each store's price on the item, and note cheaper Kroger alternatives.
   * Prices less than a day old are reused, so re-running doesn't use up the API quota.
   */
  async function compareList(refresh = false) {
    const useKroger = live && Boolean(profile?.kroger_location_id);
    if (live && !profile?.kroger_location_id && !walmartLive) return setStorePicker(true);
    const todo = items.filter((i) => !i.checked);
    const fresh = (at?: string) => !refresh && at && Date.now() - new Date(at).getTime() < 24 * 3600 * 1000;
    setSwaps([]);
    setPricing({ done: 0, total: todo.length });
    const found: typeof swaps = [];
    let failed: string | null = null;
    for (const [n, item] of todo.entries()) {
      const term = item.name.replace(/,.*$/, "").trim(); // "Eggs, 1 dozen" → "Eggs"
      const sp = { ...(item.store_prices ?? {}) };
      const now = new Date().toISOString();
      try {
        if (useKroger && !fresh(sp.kroger?.at)) {
          const res = await authedFetch(`/api/prices/groceries?q=${encodeURIComponent(term)}&locationId=${profile!.kroger_location_id}`);
          const body = await res.json();
          if (!res.ok) throw new Error(`Kroger: ${body.error ?? "lookup failed"}`);
          const offers = (body.offers as GroceryOffer[]).filter((o) => o.price != null);
          if (offers.length) {
            const label = (o: GroceryOffer) => `${o.name}${o.size ? ` (${o.size})` : ""}`;
            // Rank on name + size so "(12 ct)" or "(1 gal)" can match the list item's size.
            const counted = item.quantity > 1 && !/,\s*\d/.test(item.name);
            // Produce sold by the pound: for counted items ("6 bananas") use an estimated price per piece.
            const priced = offers.map((o) => {
              const each = o.byWeight && counted ? eachPrice(o.price!, item.name) : null;
              return each ? { ...o, price: each.price, size: `about ${each.lb} lb each at ${money(o.price!)}/lb` } : o;
            });
            const ranked = rankMatches(item.name, priced.map((o) => ({ ...o, name: label(o), price: o.price! })), item.unit_price, counted)
              .map((r) => priced.find((o) => o.productId === r.productId)!);
            const best = ranked[0];
            sp.kroger = { price: best.price!, name: label(best), url: best.url, at: now, flag: suspicious(best.price!, item.unit_price),
              alts: ranked.slice(1, 5).map((o) => ({ price: o.price!, name: label(o), url: o.url })) };
            const cheapest = priced.slice(0, 8).reduce((a, b) => (b.price! < a.price! ? b : a));
            if (cheapest.productId !== best.productId && cheapest.price! < best.price!)
              found.push({ itemId: item.id, itemName: item.name, qty: item.quantity, current: best, cheaper: cheapest });
          }
        }
        if (walmartLive && !fresh(sp.walmart?.at)) {
          // Use the item's full name for Walmart (sizes help it match the right product).
          const res = await authedFetch(`/api/prices/walmart?q=${encodeURIComponent(item.name)}`);
          const body = await res.json();
          if (!res.ok) throw new Error(`Walmart: ${body.error ?? "lookup failed"}`);
          const offers = body.offers as WalmartOffer[];
          const ranked = rankMatches(item.name, offers, item.unit_price, item.quantity > 1 && !/,\s*\d/.test(item.name));
          const best = ranked[0];
          // Compare with the user's estimate, or else Kroger's price for the same item.
          const reference = item.unit_price ?? (sp.kroger && !sp.kroger.flag ? sp.kroger.price : null);
          if (best) sp.walmart = { price: best.price, name: best.name, url: best.url, unit: best.unitPrice, at: now, flag: suspicious(best.price, reference),
            alts: ranked.slice(1, 5).map((o) => ({ price: o.price, name: o.name, url: o.url, unit: o.unitPrice })) };
        }
        const prices = (["kroger", "walmart", "safeway", "winco"] as StoreKey[]).map((k) => (sp[k]?.flag ? undefined : sp[k]?.price)).filter((p): p is number => typeof p === "number");
        await update("grocery_items", item.id, {
          store_prices: sp,
          ...(item.unit_price == null && prices.length ? { unit_price: Math.min(...prices), price_source: "manual" as const } : {}),
        });
      } catch (e) {
        failed = e instanceof Error ? e.message : "Lookup failed";
        break;
      }
      setPricing({ done: n + 1, total: todo.length });
    }
    setSwaps(found);
    setPricing(null);
    if (failed) toast(/store_prices/.test(failed) ? "Run supabase/migrations/002_store_prices.sql in Supabase first (see README)." : failed, "error");
    else toast(`Compared ${todo.length} items`);
  }

  /** Save a price you looked up yourself (Safeway, WinCo, or an override). */
  /** Swap a live store's matched product for one of the other search results. */
  async function chooseMatch(item: GroceryItem, store: StoreKey, altIndex: number) {
    const cur = item.store_prices?.[store];
    if (!cur) return;
    let next = { ...cur, flag: false }; // -1: "Count this price anyway"
    if (altIndex >= 0) {
      const alt = cur.alts?.[altIndex];
      if (!alt) return;
      const alts = [...cur.alts!];
      alts[altIndex] = { price: cur.price, name: cur.name ?? "Previous match", url: cur.url ?? null, unit: cur.unit };
      next = { ...cur, ...alt, alts, flag: false }; // you picked it, so it counts
    }
    const sp = { ...(item.store_prices ?? {}), [store]: next };
    await safe(update("grocery_items", item.id, { store_prices: sp }));
  }

  async function setManualPrice(item: GroceryItem, store: StoreKey, value: string) {
    const sp = { ...(item.store_prices ?? {}) };
    if (value.trim() === "") delete sp[store];
    else {
      const p = parseAmount(value);
      if (!Number.isFinite(p) || p < 0) return toast("Enter a valid price.", "error");
      if (sp[store]?.price === p) return;
      sp[store] = { price: p, at: new Date().toISOString(), manual: true };
    }
    await safe(update("grocery_items", item.id, { store_prices: sp }));
  }

  /** Use one store's prices (or the cheapest per item) as the list's planned prices. */
  async function usePrices(store: StoreKey | "mix") {
    let n = 0;
    for (const i of items) {
      const options = (["kroger", "walmart", "safeway", "winco"] as StoreKey[])
        .filter((k) => typeof i.store_prices?.[k]?.price === "number" && !i.store_prices?.[k]?.flag)
        .map((k) => ({ k, p: i.store_prices![k]! }));
      const pick = store === "mix" ? options.sort((a, b) => a.p.price - b.p.price)[0] : options.find((o) => o.k === store);
      if (!pick) continue;
      await safe(update("grocery_items", i.id, { unit_price: pick.p.price, price_source: pick.k, product_name: pick.p.name ?? null, product_url: pick.p.url ?? null }));
      n++;
    }
    toast(`Updated ${n} item prices`);
  }

  async function applySwap(sw: (typeof swaps)[number]) {
    try {
      await update("grocery_items", sw.itemId, {
        unit_price: sw.cheaper.price, price_source: "kroger",
        product_name: `${sw.cheaper.name}${sw.cheaper.size ? ` (${sw.cheaper.size})` : ""}`, product_url: sw.cheaper.url,
      });
      setSwaps((list) => list.filter((x) => x.itemId !== sw.itemId));
      toast(`Switched — saving ${money((sw.current.price! - sw.cheaper.price!) * sw.qty)}`);
    } catch (e) { toast(e instanceof Error ? e.message : "Update failed", "error"); }
  }

  const groceryBudget = f.statuses.find((s) => s.category === "Groceries");
  const tripBudget = profile?.grocery_trip_budget ?? null;
  const lineTotal = (i: GroceryItem) => (i.unit_price == null ? 0 : fromCents(toCents(i.unit_price) * i.quantity));
  const totalC = items.reduce((s, i) => s + toCents(lineTotal(i)), 0);
  const total = fromCents(totalC);
  const unpriced = items.filter((i) => i.unit_price == null).length;
  const checkedTotal = fromCents(items.filter((i) => i.checked).reduce((s, i) => s + toCents(lineTotal(i)), 0));
  const over = tripBudget != null ? fromCents(totalC - toCents(tripBudget)) : null;
  const expensive = [...items].filter((i) => i.unit_price != null).sort((a, b) => lineTotal(b) - lineTotal(a)).slice(0, 3);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    // "3 bananas" → 3 × Bananas; "2 lb chicken" → Chicken, 2 lb. A quantity typed in the box wins over one in the text.
    const parsed = parseItemInput(name);
    const typedQty = Math.round(Number(qty) || 1);
    const q = Math.max(1, Math.min(99, typedQty > 1 ? typedQty : parsed.quantity));
    const p = price.trim() === "" ? null : parseAmount(price);
    if (p !== null && (!Number.isFinite(p) || p < 0)) return toast("Enter a valid price or leave it blank.", "error");
    try {
      const created = await create("grocery_items", { name: parsed.name, quantity: q, unit_price: p, price_source: "manual", product_name: null, product_url: null, checked: false });
      setName(""); setQty("1"); setPrice("");
      // With live prices on and no price typed, go straight to choosing the product.
      if (p === null && (walmartLive || (live && profile?.kroger_location_id)) && created) setFinding(created as GroceryItem);
    } catch (err) { toast(err instanceof Error ? err.message : "Couldn't add item", "error"); }
  }

  async function saveBudget(v: string) {
    const n = v.trim() === "" ? null : parseAmount(v);
    if (n !== null && (!Number.isFinite(n) || n < 0)) return toast("Enter a valid budget.", "error");
    try { await saveProfile({ grocery_trip_budget: n }); toast("Grocery budget saved"); }
    catch (err) { toast(err instanceof Error ? err.message : "Save failed", "error"); }
  }

  const safe = (p: Promise<unknown>) => p.catch((err) => {
    const msg = err instanceof Error ? err.message : "Update failed";
    toast(/store_prices|price_source_check/.test(msg) ? "One-time database update needed: run supabase/migrations/002_store_prices.sql in Supabase." : msg, "error");
  });

  return (
    <div className="grid g-main">
      <div className="stack">
        <div className="card" data-tour="grocery">
          <div className="card-head">
            <h2>Grocery list <span className="small muted" style={{ fontWeight: 500 }}>· {items.length} items</span></h2>
            {(live || walmartLive) && items.length > 0 && (
              <button className="sm primary" onClick={() => compareList()} disabled={pricing !== null}>
                {pricing ? `Checking prices ${pricing.done}/${pricing.total}…` : "Compare stores"}
              </button>
            )}
          </div>
          <form onSubmit={add} className="row wrap" style={{ gap: 8 }}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add an item, e.g. 3 bananas or white bread" style={{ flex: "2 1 200px" }} maxLength={80} aria-label="Item" />
            <input value={qty} onChange={(e) => setQty(e.target.value)} type="number" min={1} max={99} style={{ width: 70 }} aria-label="Quantity" />
            <div style={{ width: 120 }}><MoneyInput value={price} onChange={setPrice} placeholder="Price" /></div>
            <button className="primary" type="submit"><IconPlus width={15} /> Add</button>
          </form>
          <p className="hint mt-8">{live || walmartLive ? "Type what you need, like “3 bananas” or “white bread”, and pick the exact product from live store prices. Price is optional." : "Price is your estimate per item (optional)."}</p>

          {items.length === 0 ? (
            <div className="empty"><h3>Your list is empty</h3><p>Add what you need this week and DollarIQ will keep a running total against your budget.</p></div>
          ) : (
            <div className="table-wrap mt-12">
              <table>
                <thead><tr><th style={{ width: 30 }} /><th>Item</th><th>Qty</th><th className="amount">Each</th><th className="amount">Total</th><th /></tr></thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id} style={{ opacity: i.checked ? 0.55 : 1 }}>
                      <td><input type="checkbox" checked={i.checked} aria-label={`Got ${i.name}`} onChange={(e) => safe(update("grocery_items", i.id, { checked: e.target.checked }))} /></td>
                      <td>
                        <div style={{ fontWeight: 600, textDecoration: i.checked ? "line-through" : undefined }}>{i.name}</div>
                        {i.product_name && i.price_source !== "manual" && (
                          <div className="tiny muted" style={{ maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {STORES.find((st) => st.key === i.price_source)?.label}: {i.product_url ? <a href={i.product_url} target="_blank" rel="noopener noreferrer">{i.product_name}</a> : i.product_name}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="row" style={{ gap: 2 }}>
                          <button className="icon-btn" onClick={() => i.quantity > 1 && safe(update("grocery_items", i.id, { quantity: i.quantity - 1 }))} aria-label="Decrease">−</button>
                          <span className="num" style={{ minWidth: 18, textAlign: "center" }}>{i.quantity}</span>
                          <button className="icon-btn" onClick={() => i.quantity < 99 && safe(update("grocery_items", i.id, { quantity: i.quantity + 1 }))} aria-label="Increase">+</button>
                        </div>
                      </td>
                      <td className="amount">
                        {i.unit_price != null ? money(i.unit_price) : <span className="muted">—</span>}
                        <div className="tiny muted">{i.unit_price == null ? "no price" : i.price_source === "manual" ? "your estimate" : `${STORES.find((st) => st.key === i.price_source)?.label} price`}</div>
                      </td>
                      <td className="amount" style={{ fontWeight: 650 }}>{i.unit_price != null ? money(lineTotal(i)) : "—"}</td>
                      <td className="actions">
                        <button className="sm" onClick={() => setFinding(i)}>{live || walmartLive ? (i.product_name ? "Change" : "Choose product") : "Set price"}</button>
                        <button className="icon-btn" aria-label="Delete" onClick={() => safe(remove("grocery_items", i.id))}><IconTrash /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {items.some((i) => i.checked) && (
            <div className="row wrap between mt-16" style={{ background: "var(--surface-2)", borderRadius: 12, padding: 12 }}>
              <span className="small">Checked items: <strong>{money(checkedTotal)}</strong> (estimated)</span>
              <div className="row">
                <button className="sm" onClick={() => Promise.all(items.filter((i) => i.checked).map((i) => remove("grocery_items", i.id))).catch(() => toast("Couldn't clear items", "error"))}>Clear checked</button>
                <button className="sm primary" onClick={() => setLogging(checkedTotal)}>Log trip as expense</button>
              </div>
            </div>
          )}
        </div>

        {items.length > 0 && (
          <StoreTable items={items} live={live} walmartLive={walmartLive} onManual={setManualPrice} onChoose={chooseMatch} onUse={usePrices}
            onRefresh={() => compareList(true)} busy={pricing !== null} hasStore={Boolean(profile?.kroger_location_id)} />
        )}

        {swaps.length > 0 && (
          <div className="card" style={{ borderColor: "#cfe9df" }}>
            <div className="card-head">
              <h2>Cheaper swaps found</h2>
              <span className="pill good">Save up to {money(swaps.reduce((s, w) => s + (w.current.price! - w.cheaper.price!) * w.qty, 0))}</span>
            </div>
            <p className="small muted">Same store, similar products. Check the size before switching — a cheaper item can also be smaller.</p>
            <div className="list mt-8">
              {swaps.map((w) => (
                <div key={w.itemId} className="list-row" style={{ alignItems: "flex-start" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{w.itemName}</strong>
                    <div className="tiny muted">Now: {w.current.name}{w.current.size ? ` (${w.current.size})` : ""} — {money(w.current.price!)}</div>
                    <div className="tiny good-text">Try: <a href={w.cheaper.url} target="_blank" rel="noopener noreferrer">{w.cheaper.name}</a>{w.cheaper.size ? ` (${w.cheaper.size})` : ""} — {money(w.cheaper.price!)}</div>
                  </div>
                  <button className="sm" onClick={() => applySwap(w)}>Switch · save {money((w.current.price! - w.cheaper.price!) * w.qty)}</button>
                </div>
              ))}
            </div>
          </div>
        )}

        {live && (
          <div className="card row wrap between">
            <div>
              <h3>Your Kroger-family store <span className="tiny muted" style={{ fontWeight: 500 }}>(optional)</span></h3>
              <p className="small muted">{profile?.kroger_location_name ?? "Adds Kroger, Fred Meyer or QFC prices next to Walmart's. Not near one? Walmart prices still work."}</p>
            </div>
            <button className="sm" onClick={() => setStorePicker(true)}>{profile?.kroger_location_id ? "Change store" : "Choose store"}</button>
          </div>
        )}
      </div>

      <div className="stack">
        <div className="card">
          <h2>Trip budget</h2>
          <div className="row mt-12" style={{ gap: 8 }}>
            <MoneyInput value={budgetInput} onChange={setBudgetInput} placeholder="e.g. 80" />
            <button className="sm" onClick={() => saveBudget(budgetInput)}>Save</button>
          </div>
          {groceryBudget && (
            <p className="hint mt-8">
              {money(Math.max(0, groceryBudget.remaining))} left in your Groceries budget this month.{" "}
              {groceryBudget.remaining > 0 && <a href="#" onClick={(e) => { e.preventDefault(); const v = String(Math.max(0, groceryBudget.remaining)); setBudgetInput(v); saveBudget(v); }}>Use it</a>}
            </p>
          )}
          <div className="mt-16">
            <div className="row between"><span className="muted small">Estimated total</span><strong className="num" style={{ fontSize: 22 }}>{money(total)}</strong></div>
            {tripBudget != null && tripBudget > 0 && (
              <>
                <div className="mt-8"><Progress value={total / tripBudget} status={total > tripBudget ? "over" : total / tripBudget >= 0.8 ? "warning" : "ok"} thick /></div>
                <div className={`small mt-8 ${over! > 0 ? "bad-text" : "good-text"}`}>
                  {over! > 0 ? `${money(over!)} over your ${money(tripBudget)} budget` : `${money(-over!)} under your ${money(tripBudget)} budget`}
                </div>
              </>
            )}
            {unpriced > 0 && <p className="hint mt-8">{unpriced} item{unpriced === 1 ? " has" : "s have"} no price yet, so the total is incomplete.</p>}
          </div>
        </div>

        {over !== null && over > 0 && expensive.length > 0 && (
          <Callout kind="caution" title="Ways to get under budget">
            Your biggest items: {expensive.map((i) => `${i.name} (${money(lineTotal(i))})`).join(", ")}.
            {" "}{live ? "Use “Find price” to look for a cheaper brand or size at your store." : "Look for a store brand or a different size of these first."}
          </Callout>
        )}

        <div className="card">
          <h2>Grocery savings playbook</h2>
          <ul className="small" style={{ paddingLeft: 18, margin: "10px 0 0", display: "grid", gap: 7, color: "var(--ink-2)" }}>
            <li><b>Compare unit prices</b> (per oz / per lb), not package prices — bigger isn&apos;t always cheaper.</li>
            <li><b>Store brands</b> are usually noticeably cheaper than name brands for staples like rice, milk, and canned goods.</li>
            <li><b>Plan around sales</b>: build meals from what&apos;s on promo this week{live ? " (Kroger promo prices are shown in “Find price”)" : ""}.</li>
            <li><b>Buy staples in bulk</b> only if you&apos;ll use them before they expire.</li>
            <li><b>Shop with this list</b> and check items off — unplanned items are where budgets slip.</li>
          </ul>
          {!live && <p className="tiny muted mt-12">Live grocery prices (Kroger API) aren&apos;t configured on this deployment, so prices here are your own estimates.</p>}
        </div>
      </div>

      {finding && <ProductPicker item={items.find((i) => i.id === finding.id) ?? finding} live={live} walmartLive={walmartLive} locationId={profile?.kroger_location_id ?? null}
        storeName={profile?.kroger_location_name ?? null} onPickStore={() => { setFinding(null); setStorePicker(true); }} onClose={() => setFinding(null)} />}
      {storePicker && <StorePicker onClose={() => setStorePicker(false)} />}
      {logging !== null && (
        <TransactionForm onClose={() => setLogging(null)} defaults={{ type: "expense", amount: logging, category: "Groceries", description: "Grocery trip" }} />
      )}
    </div>
  );
}

type PickOption = { store: "kroger" | "walmart"; id: string; name: string; size: string | null; price: number; perLb: number | null;
  eachNote: string | null; unit: string | null; image: string | null; url: string; sale: boolean; regular: number | null };

/**
 * Pick a product for a grocery item. Opens automatically after you add an item, and from "Choose product".
 * Searches Walmart and your Kroger-family store at the same time and shows the best matches first.
 */
function ProductPicker({ item, live, walmartLive, locationId, storeName, onClose, onPickStore }: {
  item: GroceryItem; live: boolean; walmartLive: boolean; locationId: string | null; storeName: string | null; onClose: () => void; onPickStore: () => void;
}) {
  const { update } = useData();
  const toast = useToast();
  const [manual, setManual] = useState(item.unit_price != null ? String(item.unit_price) : "");
  const [q, setQ] = useState(item.name.replace(/,.*$/, ""));
  const [results, setResults] = useState<{ kroger: PickOption[] | null; walmart: PickOption[] | null }>({ kroger: null, walmart: null });
  const [errors, setErrors] = useState<{ kroger?: string; walmart?: string }>({});
  const [busy, setBusy] = useState(false);
  const useKroger = live && Boolean(locationId);
  // Counted items ("3 bananas") are priced per piece; produce sold by the pound gets a per-piece estimate.
  const counted = item.quantity > 1 && !/,\s*\d/.test(item.name);

  async function search(term = q) {
    setBusy(true); setErrors({});
    const query = term.trim() || item.name;
    const fullQuery = item.name.includes(",") && term === item.name.replace(/,.*$/, "") ? item.name : query; // keep the size for Walmart
    const tasks: Promise<void>[] = [];
    if (useKroger) tasks.push((async () => {
      try {
        const res = await authedFetch(`/api/prices/groceries?q=${encodeURIComponent(query)}&locationId=${locationId}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "Search failed");
        const offers = (body.offers as GroceryOffer[]).filter((o) => o.price != null);
        const label = (o: GroceryOffer) => `${o.name}${o.size ? ` (${o.size})` : ""}`;
        const ranked = rankMatches(item.name, offers.map((o) => ({ ...o, name: label(o), price: o.price! })), item.unit_price, counted)
          .map((r) => offers.find((o) => o.productId === r.productId)!);
        setResults((r) => ({ ...r, kroger: ranked.map((o) => {
          const each = o.byWeight && counted ? eachPrice(o.price!, item.name) : null;
          return { store: "kroger", id: o.productId, name: o.name, size: o.byWeight ? (each ? null : "per lb") : o.size, price: each?.price ?? o.price!, perLb: o.byWeight ? o.price! : null,
            eachNote: each ? `${money(o.price!)}/lb × about ${each.lb} lb each` : o.byWeight ? `Sold by weight: ${money(o.price!)}/lb` : null,
            unit: null, image: o.image, url: o.url, sale: o.promo != null, regular: o.promo != null ? o.regular : null };
        }) }));
      } catch (e) { setErrors((x) => ({ ...x, kroger: e instanceof Error ? e.message : "Search failed" })); setResults((r) => ({ ...r, kroger: [] })); }
    })());
    if (walmartLive) tasks.push((async () => {
      try {
        const res = await authedFetch(`/api/prices/walmart?q=${encodeURIComponent(fullQuery)}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "Search failed");
        const ranked = rankMatches(item.name, body.offers as WalmartOffer[], item.unit_price, counted);
        setResults((r) => ({ ...r, walmart: ranked.map((o) => ({ store: "walmart", id: o.productId, name: o.name, size: null, price: o.price, perLb: null,
          eachNote: null, unit: o.unitPrice, image: o.image, url: o.url, sale: false, regular: null })) }));
      } catch (e) { setErrors((x) => ({ ...x, walmart: e instanceof Error ? e.message : "Search failed" })); setResults((r) => ({ ...r, walmart: [] })); }
    })());
    await Promise.all(tasks);
    setBusy(false);
  }
  useEffect(() => { if (useKroger || walmartLive) search(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  /** Use this product: it becomes the item's price, and both stores' best matches fill in the store comparison. */
  async function pick(o: PickOption) {
    const now = new Date().toISOString();
    const toStore = (x: PickOption) => ({ price: x.price, name: `${x.name}${x.size ? ` (${x.size})` : ""}`, url: x.url, unit: x.unit ?? x.eachNote, at: now });
    const sp = { ...(item.store_prices ?? {}) };
    for (const key of ["kroger", "walmart"] as const) {
      const list = results[key];
      if (!list?.length) continue;
      const chosen = key === o.store ? o : list[0];
      sp[key] = { ...toStore(chosen), flag: key === o.store ? false : suspicious(chosen.price, o.price),
        alts: list.filter((x) => x.id !== chosen.id).slice(0, 4).map((x) => ({ price: x.price, name: `${x.name}${x.size ? ` (${x.size})` : ""}`, url: x.url, unit: x.unit ?? x.eachNote })) };
    }
    try {
      await update("grocery_items", item.id, { unit_price: o.price, price_source: o.store, product_name: `${o.name}${o.size ? ` (${o.size})` : ""}`, product_url: o.url, store_prices: sp });
      toast(`${item.name}: ${money(o.price)} at ${o.store === "kroger" ? "Kroger" : "Walmart"}`);
      onClose();
    } catch (e) { toast(e instanceof Error && /store_prices/.test(e.message) ? "Run supabase/migrations/002_store_prices.sql in Supabase first." : e instanceof Error ? e.message : "Update failed", "error"); }
  }
  async function saveManual() {
    const p = manual.trim() === "" ? null : parseAmount(manual);
    if (p !== null && (!Number.isFinite(p) || p < 0)) return toast("Enter a valid price.", "error");
    try { await update("grocery_items", item.id, { unit_price: p, price_source: "manual", product_name: null, product_url: null }); onClose(); }
    catch (e) { toast(e instanceof Error ? e.message : "Update failed", "error"); }
  }

  const cheapest = Math.min(...[...(results.kroger ?? []).slice(0, 6), ...(results.walmart ?? []).slice(0, 6)].map((o) => o.price));
  const column = (key: "kroger" | "walmart", title: string, sub: string) => {
    const list = results[key];
    return (
      <div style={{ minWidth: 0 }}>
        <h3>{title}</h3>
        <div className="tiny muted">{sub}</div>
        {errors[key] && <div className="form-error mt-8">{errors[key]}</div>}
        {list === null ? <div className="mt-12"><Spinner /></div> : list.length === 0 ? <p className="muted small mt-8">No matches. Try different words.</p> : (
          <div className="list mt-8">
            {list.slice(0, 6).map((o, idx) => (
              <div key={o.id} className={`product ${idx === 0 ? "best" : ""}`} style={{ gridTemplateColumns: "44px 1fr auto", gap: 10 }}>
                {o.image ? <img src={o.image} alt="" style={{ width: 44, height: 44 }} loading="lazy" /> : <div className="ph" style={{ width: 44, height: 44 }} />}
                <div style={{ minWidth: 0 }}>
                  <div className="small" style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                    <a href={o.url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>{o.name}</a>
                  </div>
                  <div className="tiny muted row wrap" style={{ gap: 4 }}>
                    {o.size && <span>{o.size}</span>}{o.unit && <span>{o.unit}</span>}{o.eachNote && <span>{o.eachNote}</span>}
                    {idx === 0 && <span className="pill info">Best match</span>}
                    {o.price === cheapest && <span className="pill good">Lowest</span>}
                    {o.sale && <span className="pill warn">Sale</span>}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="price" style={{ fontSize: 16 }}>{money(o.price)}{o.eachNote && counted && o.perLb ? <span className="tiny muted"> ea</span> : null}</div>
                  {o.regular && <div className="tiny muted" style={{ textDecoration: "line-through" }}>{money(o.regular)}</div>}
                  <button className="sm primary mt-8" onClick={() => pick(o)}>Choose</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <Modal title={`Which ${item.name.replace(/,.*$/, "").toLowerCase()}?`} onClose={onClose} wide>
      <div className="stack" style={{ gap: 14 }}>
        {(useKroger || walmartLive) && (
          <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); setResults({ kroger: useKroger ? null : [], walmart: walmartLive ? null : [] }); search(); }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search for a product" placeholder="Search, e.g. whole wheat bread" />
            <button className="sm" type="submit" disabled={busy}>{busy ? "Searching…" : "Search"}</button>
          </form>
        )}
        {item.quantity > 1 && <p className="small muted">You need {item.quantity}, so prices shown are for one; the list multiplies by {item.quantity}.</p>}
        <div className="grid" style={{ gridTemplateColumns: useKroger && walmartLive ? "1fr 1fr" : "1fr", gap: 16 }}>
          {walmartLive && column("walmart", "Walmart", "Walmart.com prices · works anywhere")}
          {useKroger && column("kroger", "Kroger family", storeName ?? "Your store")}
        </div>
        {live && !locationId && (
          <p className="small muted">Want Kroger, Fred Meyer or QFC prices too? <a href="#" onClick={(e) => { e.preventDefault(); onPickStore(); }}>Add your nearest Kroger-family store</a>.</p>
        )}
        {!walmartLive && !useKroger && <p className="small muted">Live prices aren&apos;t set up on this deployment, so enter your own estimate below.</p>}
        <div className="row wrap" style={{ gap: 8, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
          <span className="small">Or enter your own price:</span>
          <div style={{ width: 130 }}><MoneyInput value={manual} onChange={setManual} /></div>
          <button className="sm" onClick={saveManual}>Save</button>
          <span style={{ flex: 1 }} />
          <button className="sm ghost" onClick={onClose}>Skip for now</button>
        </div>
        <p className="tiny muted">Live prices: Walmart.com via SerpApi and the Kroger Public API for your store, fetched now. In-store prices can differ. Items sold by the pound are estimated from a typical weight per piece.</p>
      </div>
    </Modal>
  );
}

function StorePicker({ onClose }: { onClose: () => void }) {
  const { profile, saveProfile } = useData();
  const toast = useToast();
  const [zip, setZip] = useState(profile?.zip_code ?? "");
  const [stores, setStores] = useState<{ locationId: string; name: string; chain: string; address: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function find() {
    setBusy(true); setError(null);
    try {
      const res = await authedFetch(`/api/prices/stores?zip=${encodeURIComponent(zip.trim())}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Lookup failed");
      setStores(body.stores);
    } catch (e) { setError(e instanceof Error ? e.message : "Lookup failed"); }
    finally { setBusy(false); }
  }
  return (
    <Modal title="Choose your Kroger-family store" onClose={onClose}>
      <div className="row" style={{ gap: 8 }}>
        <input value={zip} onChange={(e) => setZip(e.target.value)} placeholder="ZIP code" maxLength={5} inputMode="numeric" onKeyDown={(e) => e.key === "Enter" && find()} />
        <button className="primary" onClick={find} disabled={busy}>{busy ? "Finding…" : "Find stores"}</button>
      </div>
      <p className="hint mt-8">Includes Kroger, Fred Meyer, QFC, Ralphs, King Soopers, Fry&apos;s, Smith&apos;s and other Kroger-owned stores.</p>
      {error && <div className="form-error mt-8">{error}</div>}
      {stores && stores.length === 0 && <p className="muted mt-12">No Kroger-family stores within 100 miles of that ZIP. You can still compare Walmart, Safeway and WinCo prices.</p>}
      <div className="list mt-8">
        {stores?.map((s) => (
          <div key={s.locationId} className="list-row">
            <div style={{ flex: 1 }}><strong>{s.name}</strong><div className="tiny muted">{s.address}</div></div>
            <button className="sm" onClick={async () => {
              try { await saveProfile({ kroger_location_id: s.locationId, kroger_location_name: `${s.name} — ${s.address}`, zip_code: zip.trim() }); toast("Store saved"); onClose(); }
              catch (e) { toast(e instanceof Error ? e.message : "Save failed", "error"); }
            }}>Select</button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/** Side-by-side prices for the grocery list at each store, with totals and the cheapest option. */
function StoreTable({ items, live, walmartLive, onManual, onChoose, onUse, onRefresh, busy, hasStore }: {
  items: GroceryItem[]; live: boolean; walmartLive: boolean; busy: boolean; hasStore: boolean;
  onManual: (i: GroceryItem, s: StoreKey, v: string) => void; onChoose: (i: GroceryItem, s: StoreKey, alt: number) => void; onUse: (s: StoreKey | "mix") => void; onRefresh: () => void;
}) {
  const stores = STORES.filter((s) => s.live === null || (s.live === "kroger" ? live : walmartLive));
  const c = compareStores(items, stores.map((s) => s.key));
  const label = (k: StoreKey) => STORES.find((s) => s.key === k)!.label;
  const anyLive = live || walmartLive;
  const priced = Object.values(c.totals).some((t) => t.priced > 0);

  return (
    <div className="card">
      <div className="card-head">
        <h2>Store comparison</h2>
        {anyLive && priced && <button className="sm ghost" onClick={onRefresh} disabled={busy}>Refresh prices</button>}
      </div>
      {!anyLive && (
        <p className="small muted">Live Kroger and Walmart prices aren&apos;t connected yet (see Settings). You can still type in prices you find at each store; use the 🔍 links to look them up.</p>
      )}
      {live && !hasStore && <p className="small muted">Showing Walmart prices, which work anywhere. To add a Kroger-family column (Kroger, Fred Meyer, QFC…), choose a store below. The nearest one may be a drive away; in Pullman it&apos;s Fred Meyer in Spokane.</p>}
      {anyLive && !priced && <p className="small muted">Click <b>Compare stores</b> above to look up {[live && "Kroger", walmartLive && "Walmart"].filter(Boolean).join(" and ")} prices for your list. Type in Safeway and WinCo prices yourself.</p>}

      <div className="table-wrap mt-8">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              {stores.map((s) => <th key={s.key} className="amount">{s.label}{s.live === null && <div className="tiny muted" style={{ textTransform: "none", letterSpacing: 0 }}>your prices</div>}</th>)}
            </tr>
          </thead>
          <tbody>
            {c.rows.map(({ item, cells, cheapest }) => (
              <tr key={item.id}>
                <td>
                  <div style={{ fontWeight: 600 }}>{item.name}</div>
                  {item.quantity > 1 && <div className="tiny muted">× {item.quantity}</div>}
                </td>
                {stores.map((s) => {
                  const cell = cells[s.key];
                  const info = item.store_prices?.[s.key];
                  const best = cheapest === s.key && c.rows.length > 0 && Object.values(cells).filter(Boolean).length > 1;
                  if (s.live === null) {
                    return (
                      <td key={s.key} className="amount" style={{ minWidth: 110 }}>
                        <div className="row" style={{ gap: 4, justifyContent: "flex-end" }}>
                          <a href={s.search(item.name)} target="_blank" rel="noopener noreferrer" title={`Search ${s.label}`} style={{ textDecoration: "none" }}>🔍</a>
                          <input key={`${item.id}-${s.key}-${info?.price ?? ""}`} defaultValue={info?.price != null ? info.price.toFixed(2) : ""} placeholder="—"
                            inputMode="decimal" aria-label={`${s.label} price for ${item.name}`}
                            onBlur={(e) => onManual(item, s.key, e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                            style={{ width: 72, padding: "5px 8px", textAlign: "right", fontWeight: best ? 700 : 400, borderColor: best ? "var(--brand-2)" : undefined }} />
                        </div>
                      </td>
                    );
                  }
                  if (info?.flag) {
                    return (
                      <td key={s.key} className="amount" style={{ minWidth: 110 }}>
                        <span className="muted" style={{ textDecoration: "line-through" }}>{money(info.price)}</span>
                        <div className="tiny warn-text">No close match. Not counted</div>
                        <div className="tiny muted" style={{ maxWidth: 160, marginLeft: "auto", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={info.name ?? ""}>
                          {info.url ? <a href={info.url} target="_blank" rel="noopener noreferrer">{info.name ?? "View"}</a> : info.name}
                        </div>
                        <select aria-label={`Other ${s.label} matches for ${item.name}`} value="" onChange={(e) => e.target.value !== "" && onChoose(item, s.key, Number(e.target.value))}
                          style={{ marginTop: 4, maxWidth: 160, padding: "2px 6px", fontSize: 11 }}>
                          <option value="">Pick a match…</option>
                          <option value={-1}>Count {money(info.price)} anyway</option>
                          {info.alts?.map((a, i) => <option key={i} value={i}>{money(a.price)} · {a.name.slice(0, 60)}</option>)}
                        </select>
                      </td>
                    );
                  }
                  return (
                    <td key={s.key} className="amount" style={{ minWidth: 110 }}>
                      {cell ? (
                        <>
                          <span className={best ? "pill good" : ""} style={{ fontWeight: 650 }}>{money(cell.line)}</span>
                          <div className="tiny muted" style={{ maxWidth: 160, marginLeft: "auto", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={info?.name ?? ""}>
                            {info?.url ? <a href={info.url} target="_blank" rel="noopener noreferrer">{info.name ?? "View"}</a> : info?.name}
                          </div>
                          {info?.unit && <div className="tiny muted">{info.unit}</div>}
                          {info?.alts && info.alts.length > 0 && (
                            <select aria-label={`Other ${s.label} matches for ${item.name}`} value="" onChange={(e) => e.target.value !== "" && onChoose(item, s.key, Number(e.target.value))}
                              style={{ marginTop: 4, maxWidth: 160, padding: "2px 6px", fontSize: 11 }}>
                              <option value="">Not right? Pick another…</option>
                              {info.alts.map((a, i) => <option key={i} value={i}>{money(a.price)} · {a.name.slice(0, 60)}</option>)}
                            </select>
                          )}
                        </>
                      ) : <span className="muted">—</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td style={{ fontWeight: 700 }}>Total</td>
              {stores.map((s) => {
                const t = c.totals[s.key];
                return (
                  <td key={s.key} className="amount">
                    <div style={{ fontWeight: 750, fontSize: 16 }} className={c.bestStore === s.key ? "good-text" : ""}>{t.priced ? money(t.total) : "—"}</div>
                    <div className="tiny muted">{t.priced}/{items.length} priced</div>
                    {t.priced > 0 && <button className="sm ghost" style={{ marginTop: 4, padding: "3px 8px" }} onClick={() => onUse(s.key)}>Use</button>}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>

      {c.bestStore ? (
        <Callout kind="good" title={`Cheapest single store: ${label(c.bestStore)} — ${money(c.totals[c.bestStore].total)}`}>
          {(() => {
            const others = stores.filter((s) => s.key !== c.bestStore && c.totals[s.key].complete);
            const diffs = others.map((s) => `${money(c.totals[s.key].total - c.totals[c.bestStore!].total)} less than ${s.label}`);
            return <>{diffs.length ? `That's ${diffs.join(", ")}. ` : ""}</>;
          })()}
          {c.mix.complete && c.mixSavings !== null && c.mixSavings > 0.5 && (
            <>Buying each item wherever it&apos;s cheapest would cost {money(c.mix.total)} (another {money(c.mixSavings)} saved) — worth it only if you&apos;re visiting both stores anyway. <a href="#" onClick={(e) => { e.preventDefault(); onUse("mix"); }}>Use cheapest-per-item prices</a></>
          )}
        </Callout>
      ) : priced ? (
        <p className="small muted mt-12">Price every item at a store to see which store is cheapest overall.</p>
      ) : null}
      <p className="tiny muted mt-8">
        Kroger prices are for your selected store; Walmart prices are Walmart.com&apos;s listed prices and can differ in your local store. Live prices are refreshed at most once a day.
        Products are matched by name, size and your price estimate. Prices far from your estimate are marked “No close match” and left out of totals. If a match looks wrong, pick another from the list under it. Safeway and WinCo don&apos;t offer public price data, so those columns are prices you enter.
      </p>
    </div>
  );
}
