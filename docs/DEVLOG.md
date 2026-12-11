# DollarIQ — Development Log

A running record of decisions, changes, limitations and issues, for the final reflection.

## Session 1 — 2026-12-06: plan and first build

### Decisions
- **Next.js 16 + TypeScript** (same stack as my earlier bill-splitter project) so pages and secret-keeping API routes live in one Vercel deployment.
- **Supabase email/password auth, session in the browser.** Data security is enforced by Postgres Row Level Security, so even a hand-crafted request with the public key can't read another user's rows. A database trigger also stops a transaction from pointing at someone else's account.
- **Derived numbers are never stored.** Balances, budget spending and projections are recalculated from transactions, so editing or deleting a transaction can't leave a stale number anywhere.
- **One data provider for the whole app.** All of a user's rows load once into React state; every add/edit/delete writes to Supabase and then updates that state, so every page updates instantly.
- **Money math in integer cents** to avoid floating-point errors (tests check 0.1 + 0.2 style cases).
- **Transfers are their own transaction type** (e.g., paying a credit card, moving money to savings) so they change balances without counting as income or spending. Without this, paying a credit card would look like spending twice.
- **Credit cards store the amount owed**; net worth = assets − amounts owed.
- **Average month** uses the last 3 *complete* months with data (the current month is partial and would understate spending). New users fall back to the current month and the UI labels it "limited data".
- **"Can I Buy This?" separates planned from unplanned money.** A purchase that fits in its category's remaining budget was already planned, so it doesn't reduce the rest-of-month cushion or delay goals; only the portion beyond the budget does. This is the core idea that makes the feature explain *why*, not just yes/no.
- **Goal delay** = unplanned amount ÷ that goal's planned monthly contribution (shown in weeks/months).
- **Budgets repeat monthly** (one limit per category) rather than being created each month — simpler for users; history still works because spending is per month.
- **Custom CSS design system** (navy + mint palette, Plus Jakarta Sans) instead of a UI kit, to give DollarIQ its own identity.
- User chose a **new, separate Supabase project** for DollarIQ (instead of reusing the bill-splitter project).

### Pricing data research (Smart Shopping)
- **Kroger Public API** — real, store-level grocery prices (regular + promo) for Kroger-family stores; free developer account; requires choosing a store. *Used.*
- **SerpApi Google Shopping** — real prices across many retailers with links; free tier 250 searches/month. *Used.*
- **Walmart** — APIs are for marketplace sellers/approved affiliates. **Amazon** PA-API needs an Associates account with sales. **Target** has no public API. *Not used.*
- **Decision:** both live sources are optional server-side keys. When not configured, the app says so and offers retailer search links plus a calculator for prices the user finds — it never shows estimates as real prices.

### Limitations (known)
- No bank connection (Plaid etc.) — all data is entered manually, by design for this project.
- Live prices depend on third-party keys; SerpApi's free tier is small (250 searches/month), and Google Shopping results can mix similar-but-different products, refurbished items, and exclude tax/shipping.
- Kroger prices only cover Kroger-family stores (Kroger, Fred Meyer, QFC, Ralphs…); stores like Safeway, Walmart or WinCo aren't covered by any free API.
- Goal savings (`current_amount`) are tracked separately from account balances; the user updates them with "Add money". Linking a goal to a specific savings account would be a future improvement.
- Projections are straight-line (average monthly net continues); they ignore interest, investment returns, raises and irregular expenses.
- "Rest-of-month coverage" assumes the user's budgets represent their planned spending; bills with no budget aren't counted.
- "Hours of work" assumes a 40-hour week (173.33 hours/month) from average income — a rough context number.
- Recurring transactions aren't automated; users enter each one (sample data shows the pattern).

### Issues found & fixed
- Goal "months until target date" first used 30.44-day months, so Dec 6 → next Dec 6 came out as 11.99 months (required monthly $83.39 instead of $83.33). Switched to calendar-month counting; unit test now passes.
- `typescript@7` was installed by default and isn't supported by Next's tooling yet; pinned to TypeScript 5.
- Supabase's generic types reject inserts through a shared, table-generic helper; added a narrow cast in the data layer (runtime validation is still done by database constraints).
- Recharts' Pie click handler passes a sector object, not the data row; read the category from either shape.

### Testing
- 16 unit tests (Vitest) on all financial calculations — passing.
- Type check and production build — passing.
- End-to-end test in the browser: see Session 2.

## Session 2 — 2026-12-06: connecting Supabase and end-to-end testing

### Setup
- Created a separate Supabase project for DollarIQ, ran `supabase/schema.sql`, turned off email confirmation.
- Live price keys (SerpApi, Kroger) are **not** configured yet, so Smart Shopping runs in its "no made-up prices" mode.

### Tested in the browser (all passed)
- Sign up → profile name saved → empty-state onboarding → "Load sample data".
- Dashboard numbers checked by hand (net worth, cash, amount owed, budget remaining).
- Goals: edited two goals; the live preview showed the right math ($2,800 ÷ 12 months = $233.33/mo; at $250/mo → 11.2 months). Edits survived a page reload.
- What-if simulator: cutting Dining by $70/mo moved "Spring break trip" from Apr 18 to Mar 6 ($660 ÷ $220 = 3.0 months) and flagged it as hitting the target.
- Can I Buy This? ($250 headphones on the credit card): every figure checked by hand — budget $100 → −$150, card owed $439.36 → $689.36, cushion $5,530.96 → $5,380.96, emergency 3.5 → 3.4 months, goal delays 4 and 3 weeks, ≈18 hours of work.
- "Log this purchase" → transaction created → Budgets page showed Shopping over and "left to spend" dropped by exactly the $100 that was left.
- Transactions: edit ($250 → $199.99) and delete both updated totals immediately.
- Settings: "Delete all my data" (with typed confirmation) and re-adding sample data.
- Smart Shopping: retailer links, manual price comparison ($249.00 vs $199.99 → $49.01 savings), grocery list total ($34.29) and over-budget warning with suggestions.
- Mobile layout (375px): sidebar collapses to a menu; forms stack.
- No browser console errors.

### Security test (scripted, against the real database)
A second test user was created and tried to access the first user's data directly through Supabase's API (bypassing the app):
- Read every table → 0 rows. Anonymous (not logged in) → 0 rows.
- Update / delete the first user's transaction → 0 rows affected.
- Insert a row with the first user's `user_id` → rejected by row-level security.
- Insert a transaction linked to the first user's account → rejected by the ownership trigger.
- The price API routes return 401 when not signed in (protects the API quota).

### Issues found & fixed during testing
- **Credit card showed "−$24.90 owed".** The sample data paid a fixed $450/month on the card, slightly more than the charges, so the balance went negative. Sample payments now equal the previous month's actual card charges (like a real statement). Added a unit test that the sample never overpays the card.
- **Misleading "spending pace" insight.** It projected spending-so-far across the whole month, so rent paid on day 1 produced "you'd spend $6,477 this month". Replaced it with a comparison to what was typically spent *by the same day* in past months. Added a unit test.
- **All sample goals showed "Behind".** Contributions were too low for their dates; adjusted so two are on track and one is behind (a realistic mix that shows both states).
- **Verdict too harsh at the boundary.** A goal delay of exactly one month counted as a warning, which made a $150-over-budget purchase "A stretch". Now only delays longer than a month are warnings → "Fits, with tradeoffs".
- **After "Log this purchase", the page re-evaluated the same item as if buying it a second time.** It now clears the evaluation and shows a "Logged" confirmation with links to the dashboard and budgets.
- Goal chart: smoothed curves suggested non-linear saving and the axis showed odd values like "$945"; switched to straight lines and automatic axis ticks. Reworded "$41/mo short of your plan" to "Your plan is $41/mo short".

### Test accounts
- Professor test account created with sample data (credentials are in `.env.local`, which is not committed to GitHub).
- A QA account and a second "rls.check" account exist from testing; they can be deleted in Supabase → Authentication → Users.

### Still to do
- Push to a public GitHub repo and deploy to Vercel (with env variables), then set Supabase's Site URL.
- Optionally add SerpApi / Kroger keys to turn on live prices.

## Session 3 — 2026-12-06: tutorial, demo account, starter budgets, live-price setup

### Changes
- **In-app guided tour** (10 steps): a floating card that moves between pages and highlights the feature it describes. It starts automatically after "Load sample data & take the tour" and is always available from **Take the tour** in the sidebar.
- **Starter budgets** (user request): a checklist of basic categories (Housing, Groceries, Utilities, Transportation, Debt payments, Insurance, Dining on by default; more available), suggested amounts, the option to add or remove your own categories, and one click to create them all. Suggested amounts come from the user's 3-month average spending, or a typical share of income when there's no history. Added "Debt payments" and "Insurance" as categories.
- **Suggested categories** in the New budget form: categories you already spend in without a budget come first, then common basics. Tapping one fills in the category and a suggested amount.
- **Price my list at Kroger**: prices every unchecked grocery item at the chosen store in one click. It uses Kroger's most relevant match, then lists cheaper products among the top results as "swaps" with the savings and a Switch button.
- **Richer sample data** for the demo video: 6 months of history (so every chart is filled) plus one-off events (textbooks, a flight home, tutoring income, a gift, a pharmacy visit).
- Smart Shopping tabs now follow the URL (`?tab=grocery`), which was needed for the tour to switch tabs.
- **Demo account** `alex.demo@dollariq.test` with sample data (password in `.env.local`).
- `docs/TUTORIAL.md`: a how-to-use guide and a timed demo-video script.

### Decisions & limitations
- The tour highlights page sections rather than single buttons, which is more reliable when layouts change between desktop and mobile.
- "Cheaper swap" suggestions compare products from the same Kroger search, so a cheaper item may be a smaller size. The UI shows sizes and tells the user to check before switching.
- Starter-budget percentages (e.g., housing about 30% of income) are common rules of thumb, shown as suggestions the user edits — not advice.
- Live prices need free accounts the user creates themselves (SerpApi, Kroger developer). An AI assistant can't sign up for third-party services on the user's behalf.

### Tested
- Tour: all 10 steps navigate and highlight correctly, including switching to the Grocery tab.
- Starter budgets: suggested amounts verified (5% × $2,420 ≈ $120; 4% ≈ $95), adding a custom category works, and a missing amount is caught.
- Suggestion chip "Travel" filled in the 3-month average ($286.40 ÷ 3 = $95.47 → $100).

## Session 4 — 2026-12-06: compare grocery prices across stores

### Request
Compare grocery prices with Walmart and Safeway too, not just Kroger.

### Research findings
- **Walmart:** SerpApi has a Walmart search engine (`engine=walmart`) that returns Walmart.com prices (`primary_offer.offer_price`), product links and unit prices, using the same SerpApi key. Each search counts as 1 of the 250 free monthly searches. An optional `store_id` gives store-specific prices (not used yet).
- **Safeway (Albertsons) and WinCo:** no public price API, and SerpApi doesn't cover them. Scraping would break their terms of use, and Instacart's API isn't available to individual developers. **Decision:** don't fake it. Each item gets a search link and a column for the user's own price.

### Changes
- New `/api/prices/walmart` route (sign-in required) and a 24-hour server cache for SerpApi lookups, to protect the free quota.
- Grocery items now store a price per store (`store_prices`, JSON) — new migration `supabase/migrations/002_store_prices.sql`, also folded into `schema.sql`.
- **Compare stores** button: looks up Kroger (chosen store) and Walmart for every unchecked item, reusing prices less than a day old; still finds cheaper Kroger swaps.
- **Store comparison table**: Kroger, Walmart, Safeway and WinCo columns (live columns appear only when their key is set), the cheapest store per item, totals with "x/y priced", the **cheapest single store** (only stores that priced every item qualify), and the "cheapest mix" if you'd visit several stores. **Use** under a column makes those the list's planned prices for the trip budget.
- Comparison math is a pure function (`lib/storeCompare.ts`) with 3 unit tests (21 total).
- Settings shows Walmart's connection status; the tour, tutorial and README are updated.

### Limitations
- Walmart prices are Walmart.com online prices, which can differ from a local store.
- Products are matched by name (the top relevant, non-sponsored result), so sizes can differ between stores. The table shows product names and unit prices so the user can check.
- The free SerpApi plan allows about 25 lookups of a 10-item list per month.

## Session 5 — 2026-12-11: live prices switched on and tested

### Setup
- The user ran `002_store_prices.sql`, created a free SerpApi account and a Kroger developer app, and added the three keys to `.env.local`. Verified: Kroger issues a token, SerpApi shows the Free plan, and Settings shows all three sources as Connected.

### Issues found in live testing (and fixes)
1. **Wrong product matches inflated totals.** The first live run matched "Bananas" at Walmart to a $13.16 jar of freeze-dried bananas (×6 = $78.96). That made Walmart's total $102.55, against an estimate of about $34. Walmart's search (via SerpApi) returns **no fresh produce at all** for "bananas", only dried, frozen and sampler products.
   - **Fix:** a matcher (`rankMatches` in `lib/storeCompare.ts`) scores each of the top 12 results by:
     - how many of the item's words appear in the title;
     - whether the size matches (e.g. "1 gallon", "5 lb", "1 dozen" vs "(12 ct)"; pounds are converted to ounces);
     - a penalty for processed forms the item didn't ask for (freeze-dried, chips, deli lunchmeat, sampler…);
     - closeness to the user's own price estimate;
     - a small penalty for sponsored results.
   - **Fix:** a price more than 2.5× (or under 0.3×) the user's estimate, or Kroger's price when there's no estimate, is marked **"No close match. Not counted"** and left out of store totals and "Use" prices. Showing a made-up figure would be worse.
   - **Fix:** each live price keeps up to 4 other matches, so the user can pick a different product or choose "Count it anyway".
2. **Size mismatches:** half-gallon milk, 18-count eggs, 10 oz coffee. Kroger keeps the size in a separate field, so the matcher now ranks on name + size. After the fix, milk matched 1 gal, eggs 12 ct, coffee 12 oz and rice 5 lb.
3. **No Kroger store near Pullman (99163).** Kroger's location search defaults to 10 miles. The nearest Kroger-family stores are the Fred Meyers in Spokane and Coeur d'Alene, more than 50 miles away. The search radius is now 100 miles (the API maximum). The "no stores" message tells the user they can still compare Walmart, Safeway and WinCo.
4. **HTML entities in product names** ("Trimmed &amp; Ready"). Names from SerpApi and Kroger are now decoded.
5. **Resale listings in product comparison.** Searching "AirPods Pro 2" gave 37 offers, mostly Whatnot, Poshmark, Mercari and eBay listings starting at $50. That produced a misleading "Potential savings $362.95". Google Shopping didn't mark them as used.
   - **Fix:** the "New only" filter is now **"Retail stores only"**. It also hides known resale marketplaces.
   - **Fix:** prices under 40% of the typical price get an "Unusually low" tag and don't count toward savings.
   - **Fix:** the headline savings figure is now "lowest vs. typical price" instead of "lowest vs. highest".

### Results (demo account, Fred Meyer Spokane, 6-item list)
| | Kroger family | Walmart |
|---|---|---|
| Priced | 6/6 | 5/6 (bananas: no close match) |
| Total | $31.45 | $32.62 |

The cheapest single store is Kroger family. Buying each item where it's cheapest saves another $1.64. "Instant Pot Duo 6 quart" returned 10 retail offers from $99.95 (Williams-Sonoma) to $150.47 (Walmart), so the typical-price savings is $27.59.

### Limitations (for the reflection)
- Product matching is a heuristic; a store's top search result is not always the same product. The app shows what it matched, flags outliers, and lets the user pick another listing.
- Walmart.com search through SerpApi doesn't return fresh produce, so those items are best priced at Kroger, or typed in by the user.
- Google Shopping results for popular electronics lean heavily toward resale listings; with "Retail stores only", only a few offers may remain.
- SerpApi usage so far: 8 of 250 free searches this month (Kroger lookups are free).

### Tested
- 28 unit tests pass, including matching (fresh vs freeze-dried, size preference, skipping deli meat), size parsing, and flagged prices left out of totals. `tsc` is clean.

## Session 6 — 2026-12-11: automatic product picker, smarter quantities, Walmart fix

### Requests
1. Choosing a product should be automatic, like picking which white bread, instead of clicking "Find price".
2. Walmart prices weren't showing.
3. Grocery list and Compare prices should have equal priority.
4. "3 bananas" should mean 3 bananas, not 3 lb.
5. There's no Kroger near Pullman, so the professor might think features are broken.

### Changes
- **Automatic product picker** (replaces "Find price"):
  - Adding an item with no price opens "Which white bread?". It shows ranked Walmart and Kroger-family options side by side, with photos, sizes, unit prices and sale tags, and marks the best match and the lowest price.
  - **Choose** sets the item's price and product, and fills in both stores for the store comparison (with other matches saved as alternates).
  - The user can also type their own price or skip.
  - Each row's button is now "Choose product" / "Change".
- **Walmart fix:**
  - *Bug:* `requireUser` used supabase-js `getUser(token)`, which failed ("Auth session missing"). The session had also been revoked because sign-out defaulted to **global** scope: signing out on one device signs out every device on that account.
  - *Effect:* every live-price request returned 401, which showed up as "Walmart prices aren't working".
  - *Fixes:* the server checks tokens directly with Supabase Auth (`GET /auth/v1/user`). Sign-out is now `scope: "local"`, which matters when several people share a demo or test account. `authedFetch` refreshes once on 401, and if the session is really gone, it signs out so the app asks the user to sign in again instead of failing quietly.
- **Quantities** (`lib/groceryInput.ts`, 4 tests):
  - "3 bananas", "three apples" and "bananas x6" are counts.
  - "2 lb chicken" and "a dozen eggs" are sizes and stay in the name.
  - For counted produce that Kroger sells by the pound (`soldBy: WEIGHT`), the price per piece is estimated from a typical weight (banana 0.4 lb, apple 0.45 lb…) and labeled, e.g. "$1.89/lb × about 0.45 lb each".
  - The matcher prefers single items ("Each") over bags and multi-packs when the list counts pieces.
- **Equal priority:** the small toggle is replaced by two equal tool cards ("Grocery list" and "Compare prices"), each with a description and its live-data status. The page opens on the tool you used last (the grocery list the first time).
- **No Kroger nearby:**
  - Walmart is the default live source: it needs no setup, works anywhere, and is listed first.
  - The Kroger-family store is labeled optional, and the page explains it may be a drive away. The store search radius is 100 miles.
  - The professor test account is set to Fred Meyer (Spokane), the nearest Kroger-owned store to Pullman.
- **Layout fix:** on narrow screens, the single-column grid used `1fr`, which let wide tables push the page wider than the screen. It is now `minmax(0, 1fr)`.

### Tested
- Typing "white bread": the picker opened automatically (Walmart Great Value $1.52 vs Kroger $1.79 on sale). Choosing it filled both store columns.
- Typing "3 apples": quantity 3. Best matches were single apples (Walmart Honeycrisp, Each $1.19; Kroger Large Honeycrisp ≈ $0.85 each from $1.89/lb). The line total was $2.55.
- A revoked session now leads to the sign-in page. After signing in again, live prices work.
- 33 unit tests pass, `tsc` is clean, and the build succeeds.

## Session 7 — 2026-12-11: new logo
- The "$ in a mint square" logo was too basic. I drew 10 concepts in two rounds; the user picked **Money sprout**: a mint seedling growing from a gold coin on a navy tile. It stands for savings and goals growing out of everyday money decisions.
- The artwork is in `components/Logo.tsx` (`LogoMark`), used in the sidebar, the mobile header and the sign-in page, and in `app/icon.svg` (the browser-tab icon). On dark backgrounds a faint mint outline keeps the tile's edge visible.

## Session 8 — 2026-12-11: recurring bills, forgotten expenses, password reset, CSV download

### Requests
Recurring bills; a list of frequently forgotten expenses users can add; forgot password; download data. (A per-user price-search limit was considered and skipped for now.)

### Changes
- **Bills page** (`/bills`, new `bills` table with row-level security in `supabase/migrations/003_recurring_bills.sql`; a trigger makes sure a bill can only link to the user's own account):
  - Frequencies: weekly, every 2 weeks, monthly, every 3 months, yearly. Only the *next* due date is stored. **Mark paid** records an expense from the bill's account and moves the date forward one period (Jan 31 → Feb 28 → Mar 31 keeps the original day).
  - Summary: bills per month (every bill converted to a monthly amount), still due this month, monthly set-aside for yearly/quarterly bills, next bill. Overdue bills are flagged.
  - **Commonly forgotten expenses** checklist: 14 costs that don't come monthly (car registration, maintenance, renter's/car insurance, Prime, textbooks, parking permit, gifts, haircuts, copays, tax software, vet…). Each has a typical amount and a reason; **Add** opens the bill form prefilled, so the user edits it to their real cost.
- **Can I Buy This? now counts bills.** For the rest of the month, each category's commitment is the larger of its remaining budget and its bills due, so rent inside the Housing budget isn't counted twice. Bills without a budget are added on top. It also warns, as a "bad" reason, when a bill due in the next 14 days is paid from the same account and the purchase would leave too little in it.
- **Dashboard:** an "Upcoming bills" card (next 14 days).
- **Forgot password:** the sign-in page has a "Forgot password?" link. It sends a Supabase reset email and always shows the same message, so it can't be used to check whether an email has an account. The new `/reset-password` page sets the new password.
- **CSV download:** Transactions → Download CSV (the filtered list), and Settings → Download your data (transactions, accounts with current balances, budgets, bills, goals). Cells starting with `= + - @` are prefixed with `'`, so text can't run as a spreadsheet formula.
- The sample data now includes 6 bills matching its transactions (rent, utilities, Spotify, Netflix, plus yearly renter's insurance and car registration). There's also a new tour step for Bills.
- **Resilience:** if the bills table doesn't exist yet, the app still loads; the Bills page and dashboard card explain the one-time migration.

### Tested
- 42 unit tests pass:
  - date math: month-end clamping, leap years, all frequencies;
  - monthly amounts and set-asides;
  - upcoming/overdue lists;
  - bills in the evaluator, including the no-double-counting case and the same-account warning;
  - CSV quoting and formula protection.
- In the browser:
  - Before the migration, the Bills page shows the update notice and the dashboard still loads.
  - The CSV export produced the right header and rows.
  - The sign-in page switches to "Reset your password", and an invalid reset link shows a clear message.
- **Not yet tested end to end:**
  - bill create / mark paid, which needs migration 003 to be run;
  - a real reset email, since the test accounts use made-up `.test` addresses.
