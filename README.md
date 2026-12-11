# DollarIQ

A personal finance web app that helps you track money, plan budgets and goals, and **understand how a purchase affects your future before you make it**.

Built with Next.js 16, TypeScript, Supabase (auth + Postgres with row-level security) and Recharts. Hosted on Vercel.

## Features

| Page | What it does |
|---|---|
| **Dashboard** | Net worth, this month's income/spending, budget remaining, insights, interactive spending donut, 6-month income vs. spending chart, budget watch, goal progress, 12-month net worth outlook, recent activity. |
| **Transactions** | Add, edit, delete income, expenses and transfers; filter by month, type, category, search; **download as CSV**. |
| **Accounts** | Checking, savings, cash, credit cards, investments. Balances are calculated live from transactions. |
| **Bills** | Recurring bills (weekly to yearly) with what's due, overdue warnings, **Mark paid** (logs the expense and moves to the next due date), the monthly set-aside for yearly costs, and a **commonly forgotten expenses** checklist (car registration, renter's insurance, textbooks, Prime…). Bills due this month count in Can I Buy This? |
| **Budgets** | Monthly category limits with spent/remaining, month navigation, pace marker, unbudgeted spending, suggested limits from your history. |
| **Goals** | Target amount + date, progress, required monthly savings, projected finish, plan-vs-reality check, and a **what-if simulator** (cut a category → reach the goal sooner). |
| **Can I Buy This?** | Evaluates a potential purchase against your budget, paying account, rest-of-month coverage, emergency cushion and goals, then explains the verdict and suggests a plan to make it fit. |
| **Smart Shopping** | Cross-retailer price comparison with links (live via SerpApi when configured), retailer search links + manual price comparison, and a budget-aware grocery list with live Kroger prices when configured. |
| **Settings** | Name, emergency-fund target, sample data, **download your data (CSV)**, delete all data, price-source status. |
| **Sign in** | Email and password, with **Forgot password?** (emailed reset link → choose a new password). |

Every page footer includes **"Made for MIS325."**

## Setup

### 1. Supabase (one time)
1. Create a free project at <https://supabase.com>.
2. **SQL Editor → New query** → paste all of [`supabase/schema.sql`](supabase/schema.sql) → **Run**. This creates the tables and the row-level security policies so each user can only see their own data.
3. **Authentication → Sign In / Providers → Email** → turn **Confirm email** off → Save (so test accounts work immediately).
4. **Project Settings → API**: copy the **Project URL** and the **anon / publishable** key.

### 2. Environment variables
Copy `.env.example` to `.env.local` and fill in:

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
# optional live prices
SERPAPI_API_KEY=...
KROGER_CLIENT_ID=...
KROGER_CLIENT_SECRET=...
```

Never put the Supabase `service_role` key in this app.

### 3. Run locally
```bash
npm install
npm run dev
```
Open <http://localhost:3000>.

### 4. Tests
```bash
npm test
```
Unit tests cover balances (including credit cards and transfers), monthly totals, budgets, averages, goal projections and the purchase evaluator.

## Deploying to Vercel
1. Push this folder to a public GitHub repository.
2. In Vercel: **Add New → Project → Import** the repo (framework: Next.js, defaults are fine).
3. Add the same environment variables under **Settings → Environment Variables**, then deploy.
4. In Supabase → **Authentication → URL Configuration**, set the **Site URL** to your Vercel URL, and under **Redirect URLs** add `https://YOUR-APP.vercel.app/reset-password` and `http://localhost:3001/reset-password` (needed for password-reset emails).

## Live price data (optional)

| Source | What it gives | Key(s) |
|---|---|---|
| **SerpApi** — <https://serpapi.com> | Compare prices (Google Shopping, many retailers) **and** Walmart.com grocery prices. Free plan: 250 searches/month; each item looked up uses one search, and repeat lookups within 24h are cached. | `SERPAPI_API_KEY` |
| **Kroger Public API** — <https://developer.kroger.com> | Store-level grocery prices at Kroger-family stores (Kroger, Fred Meyer, QFC, Ralphs, King Soopers, Fry's, Smith's…). Free. Create an app with the **Products** and **Locations** scopes. | `KROGER_CLIENT_ID`, `KROGER_CLIENT_SECRET` |
| Safeway, WinCo | No public price data. The grocery Store comparison gives a search link per item and a column for the price you find. | — |

Put the keys in `.env.local` (and in Vercel → Settings → Environment Variables when deploying), then restart `npm run dev`.

Without keys, DollarIQ **does not show estimated prices as real ones**; it offers retailer search links and lets users compare prices they enter themselves.

### Database updates (existing databases)
New databases get everything from `schema.sql`. A database created before these features needs each migration once: Supabase → **SQL Editor** → paste the file → **Run**.
- [`supabase/migrations/002_store_prices.sql`](supabase/migrations/002_store_prices.sql): grocery store comparison.
- [`supabase/migrations/003_recurring_bills.sql`](supabase/migrations/003_recurring_bills.sql): the Bills page (table + row-level security).

Supabase's built-in email sender only allows a few emails per hour, which is fine for password resets in a class project.

## Test account
A test account with sample data is available for grading (credentials provided separately to the instructor).

## Docs
- [`docs/PLAN.md`](docs/PLAN.md) — architecture, data model, calculation rules, pricing API research.
- [`docs/DEVLOG.md`](docs/DEVLOG.md) — development log: decisions, changes, limitations and issues.
