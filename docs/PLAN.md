# DollarIQ — Architecture & Implementation Plan

DollarIQ is a personal finance web app that goes beyond tracking: it explains how today's
spending decisions affect budgets, balances and future goals.

## 1. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 16 (App Router) + TypeScript** | One codebase for pages and server API routes; first-class Vercel hosting. |
| Auth + database | **Supabase** (Postgres + Supabase Auth) | Email/password login, hosted Postgres, Row Level Security (RLS). |
| Charts | **Recharts** | Interactive SVG charts with tooltips that work with React 19. |
| Styling | Hand-written CSS design system (`app/globals.css`) | Own visual identity, no template look, no extra build tooling. |
| Tests | **Vitest** | Unit tests for every financial calculation. |
| Hosting | **Vercel**, code on a **public GitHub repo** | Course requirement. |

## 2. How the pieces fit together

```
Browser (React client)
 ├─ AuthGate ──────────── Supabase Auth (session in localStorage)
 ├─ DataProvider ─────── loads ALL of the user's rows once, keeps them in React state.
 │    every add/edit/delete → writes to Supabase → updates state → every page re-renders
 │    (this is what makes changes "update throughout the application" instantly)
 ├─ lib/finance.ts ───── pure functions: balances, monthly totals, budgets, projections
 ├─ lib/evaluate.ts ──── pure function: "Can I buy this?" purchase evaluation
 └─ Pages: Dashboard · Transactions · Accounts · Budgets · Goals · Can I Buy This? · Smart Shopping · Settings

Next.js server routes (keep third-party API keys secret)
 ├─ /api/prices/status      which live-price providers are configured
 ├─ /api/prices/products    SerpApi → Google Shopping results (cross-retailer prices + links)
 └─ /api/prices/groceries   Kroger Public API → store-level grocery prices; Kroger store lookup by ZIP
     (each route checks the caller's Supabase access token so only signed-in users can use the quota)

Supabase Postgres (every table has user_id + RLS: auth.uid() = user_id)
 profiles · accounts · transactions · budgets · goals · grocery_items
```

Derived numbers (balances, budget spent, goal projections) are **never stored**; they are
calculated from transactions every time. Editing or deleting a transaction therefore can never
leave a stale balance anywhere in the app.

## 3. Data model

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | id (= auth user), display_name, zip_code, emergency_months_target, grocery_trip_budget, kroger_location_id/name | One row per user. |
| `accounts` | name, type (checking/savings/cash/credit/investment), starting_balance | Current balance = starting balance + linked transactions. Credit cards store the **amount owed**. |
| `transactions` | type (income/expense/transfer), amount (> 0), category, description, date, account_id, to_account_id | Transfers move money between accounts (e.g., paying a credit card) and are excluded from income/expense totals. |
| `budgets` | category (unique per user), monthly_limit | A budget applies to every month. |
| `goals` | name, target_amount, current_amount, target_date, monthly_contribution | Contribution = what the user plans to set aside per month. |
| `grocery_items` | name, quantity, unit_price, price_source (manual/kroger), product_url, checked | One running grocery list per user. |

**Security:** RLS on every table with `using (auth.uid() = user_id)` and `with check (auth.uid() = user_id)`
for select/insert/update/delete. The browser only ever has the public anon key; a user physically
cannot read or modify another user's rows, even with hand-crafted API calls.

## 4. Calculations (all in `lib/finance.ts` / `lib/evaluate.ts`, unit-tested)

All money math is done in **integer cents** and converted back to dollars for display, to avoid
floating-point errors (e.g., 0.1 + 0.2).

- **Account balance**: asset accounts: start + income − expenses − transfers out + transfers in.
  Credit cards (owed): start + expenses − payments/income − transfers in + transfers out.
- **Net worth** = assets − credit card balances owed.
- **Monthly summary**: income, expenses, net, spending by category for a calendar month.
- **Budget status**: spent this month, remaining, % used; status *on track* (< 80%), *close* (80–100%), *over*.
- **Average month**: average income/expenses over the last 3 **complete** months that have data;
  falls back to the current month with a "limited data" flag for brand-new users.
- **Goal projection**: remaining = target − saved; required/month = remaining ÷ months until target
  date; months to goal at planned contribution; projected finish date; on track / behind.
- **What-if**: cutting $X/month from a spending category and redirecting it to a goal → new finish date and months saved.
- **Net worth projection**: current net worth + average monthly net × months (12-month chart).

### "Can I Buy This?" (the differentiating feature)
Inputs: item name, cost, category, how it would be paid (account). Output is a set of explained
impacts, not just yes/no:
1. **Budget** — category budget remaining before → after; whether it exceeds the budget and by how much.
2. **Account** — balance before → after (or credit card owed before → after); insufficient funds check.
3. **Rest-of-month coverage** — cash after the purchase minus the money still planned for the rest
   of the month's budgets. A purchase that fits inside its own budget is recognized as *already planned*
   and does not reduce this buffer; an unplanned purchase does.
4. **Emergency cushion** — months of average expenses covered by liquid cash, before → after, vs. the user's target.
5. **Goals** — the *unplanned* part of the purchase (amount beyond its budget) is money that would
   otherwise go to savings; we show how many weeks it would delay each goal at its planned contribution.
6. **Context** — hours of work it represents (based on average income) and share of a typical month's savings.
7. **Verdict** — *Fits comfortably / Fits with tradeoffs / A stretch / Not a good fit right now*, with every
   reason listed, plus a "how to make it fit" plan (e.g., set aside $X/month for N months).

## 5. Pricing data research (Smart Shopping)

| Source | Real prices? | Cost / access | Decision |
|---|---|---|---|
| **Kroger Public API** (developer.kroger.com) | Yes — store-level regular & promo prices for Kroger-family stores (Kroger, Fred Meyer, Ralphs, QFC, etc.) | Free developer account; OAuth client credentials; product search requires a store `locationId` | **Used** for grocery price lookup. |
| **SerpApi – Google Shopping** | Yes — prices from many retailers with links, as listed on Google Shopping | Free plan: 250 searches/month; paid plans from $25/mo | **Used** for cross-retailer product comparison. |
| Walmart APIs | Marketplace APIs are for sellers; affiliate API requires approval | Partner approval | Not used. |
| Amazon Product Advertising API | Yes | Requires an Associates account with qualifying sales | Not used. |
| Target | No public API | — | Not used (scraping violates terms). |
| Best Buy / eBay developer APIs | Yes (single retailer) | Free keys with approval | Possible future additions. |
| Open Food Facts / Open Prices | Crowd-sourced, sparse in the US | Free | Not reliable enough to show as "current prices". |

**Honesty rule:** DollarIQ never invents prices. When a provider key isn't configured the UI says
"live prices unavailable", offers retailer search links, and lets the user enter prices they found
themselves (clearly labeled as their own entries). Live results show their source and fetch time,
and a note that tax, shipping and in-store prices can differ.

## 6. Pages

| Page | Purpose |
|---|---|
| Dashboard | Net worth, this month's income/expenses, budget remaining, goal progress, spending donut, 6-month income vs. expense chart, budget alerts, recent activity. |
| Transactions | Add / edit / delete, filter by month, type, category, search. |
| Accounts | Add / edit / delete accounts; balances computed live. |
| Budgets | Monthly category budgets with spent/remaining bars and month navigation. |
| Goals | Goals with progress, projections, a feasibility check against average savings, and a what-if simulator. |
| Can I Buy This? | Purchase evaluator described above. |
| Smart Shopping | Product price comparison and budget-aware grocery list. |
| Settings | Profile, emergency-fund target, grocery store (ZIP), load sample data, clear data. |

Footer on every page: **"Made for MIS325."**

## 7. Build order (main features first)
1. Schema + RLS, auth, data layer.
2. Transactions, accounts, budgets, dashboard.
3. Goals + projections + what-if.
4. Can I Buy This?
5. Smart Shopping (live price providers + manual fallback) and grocery list.
6. Sample data, tests, polish, deployment docs.
