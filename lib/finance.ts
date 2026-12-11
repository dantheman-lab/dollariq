/**
 * Pure financial calculations. No React, no Supabase — easy to unit test.
 * All sums are done in integer cents to avoid floating point drift, then
 * returned in dollars.
 */
import type { Account, Budget, Goal, Transaction } from "./types";

// ---------- money ----------

export const toCents = (dollars: number): number => Math.round((Number(dollars) || 0) * 100);
export const fromCents = (cents: number): number => cents / 100;
/** Round to whole cents. */
export const round2 = (n: number): number => fromCents(toCents(n));
const sumCents = (values: number[]): number => values.reduce((s, v) => s + toCents(v), 0);

// ---------- dates (all local time, "YYYY-MM-DD" strings) ----------

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const todayISO = (): string => toISODate(new Date());

/** "2026-12-06" → "2026-12" */
export const monthKey = (isoDate: string): string => isoDate.slice(0, 7);

/** Shift a "YYYY-MM" key by n months. */
export function addMonths(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthLabel(key: string, style: "long" | "short" = "long"): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", {
    month: style,
    year: style === "long" ? "numeric" : "2-digit",
  });
}

export function daysInMonth(key: string): number {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

/** Parse "YYYY-MM-DD" as a local date (new Date("2026-01-05") would be UTC). */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Calendar months between two ISO dates (Dec 6 → next Dec 6 is exactly 12), days as a fraction. */
export function monthsBetween(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split("-").map(Number);
  const [y2, m2, d2] = toIso.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1) + (d2 - d1) / 30.4375;
}

/** Add a (possibly fractional) number of months to an ISO date. */
export function addMonthsToDate(iso: string, months: number): string {
  const d = parseISODate(iso);
  const whole = Math.floor(months);
  const frac = months - whole;
  const shifted = new Date(d.getFullYear(), d.getMonth() + whole, d.getDate());
  shifted.setDate(shifted.getDate() + Math.round(frac * 30.4375));
  return toISODate(shifted);
}

// ---------- accounts ----------

export const isLiability = (a: Pick<Account, "type">) => a.type === "credit";
export const isLiquid = (a: Pick<Account, "type">) =>
  a.type === "checking" || a.type === "savings" || a.type === "cash";

/**
 * Current balance of each account.
 * Asset accounts: money in the account. Credit cards: amount OWED (positive = you owe).
 */
export function accountBalances(accounts: Account[], txns: Transaction[]): Record<string, number> {
  const cents: Record<string, number> = {};
  const kind: Record<string, boolean> = {};
  for (const a of accounts) {
    cents[a.id] = toCents(a.starting_balance);
    kind[a.id] = isLiability(a);
  }
  // `sign` is the effect on an ASSET account (+ money comes in, − money goes out).
  const apply = (id: string | null, sign: 1 | -1, amount: number) => {
    if (!id || !(id in cents)) return;
    cents[id] += (kind[id] ? -sign : sign) * toCents(amount);
  };
  for (const t of txns) {
    if (t.type === "income") apply(t.account_id, 1, t.amount);
    else if (t.type === "expense") apply(t.account_id, -1, t.amount);
    else {
      apply(t.account_id, -1, t.amount);
      apply(t.to_account_id, 1, t.amount);
    }
  }
  const out: Record<string, number> = {};
  for (const id of Object.keys(cents)) out[id] = fromCents(cents[id]);
  return out;
}

export type BalanceTotals = { assets: number; liabilities: number; netWorth: number; liquid: number };

export function balanceTotals(accounts: Account[], balances: Record<string, number>): BalanceTotals {
  let assets = 0;
  let liabilities = 0;
  let liquid = 0;
  for (const a of accounts) {
    const c = toCents(balances[a.id] ?? 0);
    if (isLiability(a)) liabilities += c;
    else assets += c;
    if (isLiquid(a)) liquid += c;
  }
  return {
    assets: fromCents(assets),
    liabilities: fromCents(liabilities),
    netWorth: fromCents(assets - liabilities),
    liquid: fromCents(liquid),
  };
}

// ---------- monthly summaries ----------

export type MonthSummary = {
  month: string;
  income: number;
  expenses: number;
  net: number;
  byCategory: { category: string; amount: number }[];
};

export function monthSummary(txns: Transaction[], month: string): MonthSummary {
  let income = 0;
  let expenses = 0;
  const cats: Record<string, number> = {};
  for (const t of txns) {
    if (monthKey(t.date) !== month) continue;
    if (t.type === "income") income += toCents(t.amount);
    else if (t.type === "expense") {
      expenses += toCents(t.amount);
      cats[t.category] = (cats[t.category] ?? 0) + toCents(t.amount);
    }
  }
  return {
    month,
    income: fromCents(income),
    expenses: fromCents(expenses),
    net: fromCents(income - expenses),
    byCategory: Object.entries(cats)
      .map(([category, c]) => ({ category, amount: fromCents(c) }))
      .sort((a, b) => b.amount - a.amount),
  };
}

/** Summaries for the `count` months ending at `endMonth` (oldest first). */
export function monthlyHistory(txns: Transaction[], endMonth: string, count: number): MonthSummary[] {
  const out: MonthSummary[] = [];
  for (let i = count - 1; i >= 0; i--) out.push(monthSummary(txns, addMonths(endMonth, -i)));
  return out;
}

export type MonthlyAverage = {
  income: number;
  expenses: number;
  net: number;
  monthsUsed: number;
  /** "complete" = based on past full months; "current" = only this month's partial data; "none" = no data. */
  basis: "complete" | "current" | "none";
};

/**
 * Typical month, from the last `lookback` complete months that have any activity.
 * Falls back to the current (partial) month for new users.
 */
export function monthlyAverage(txns: Transaction[], currentMonth: string, lookback = 3): MonthlyAverage {
  const months: MonthSummary[] = [];
  for (let i = 1; i <= 12 && months.length < lookback; i++) {
    const s = monthSummary(txns, addMonths(currentMonth, -i));
    if (s.income > 0 || s.expenses > 0) months.push(s);
  }
  if (months.length === 0) {
    const cur = monthSummary(txns, currentMonth);
    if (cur.income === 0 && cur.expenses === 0)
      return { income: 0, expenses: 0, net: 0, monthsUsed: 0, basis: "none" };
    return { income: cur.income, expenses: cur.expenses, net: cur.net, monthsUsed: 1, basis: "current" };
  }
  const n = months.length;
  const income = Math.round(sumCents(months.map((m) => m.income)) / n);
  const expenses = Math.round(sumCents(months.map((m) => m.expenses)) / n);
  return {
    income: fromCents(income),
    expenses: fromCents(expenses),
    net: fromCents(income - expenses),
    monthsUsed: n,
    basis: "complete",
  };
}

// ---------- budgets ----------

export type BudgetStatusKind = "ok" | "warning" | "over";
export type BudgetStatus = {
  id: string;
  category: string;
  limit: number;
  spent: number;
  remaining: number; // may be negative
  pct: number; // 0..∞
  status: BudgetStatusKind;
};

export function budgetStatusKind(spent: number, limit: number): BudgetStatusKind {
  if (toCents(spent) > toCents(limit)) return "over";
  if (limit > 0 && spent / limit >= 0.8) return "warning";
  return "ok";
}

export function budgetStatuses(budgets: Budget[], txns: Transaction[], month: string): BudgetStatus[] {
  const summary = monthSummary(txns, month);
  const spentBy = new Map(summary.byCategory.map((c) => [c.category, c.amount]));
  return budgets
    .map((b) => {
      const spent = spentBy.get(b.category) ?? 0;
      const limit = Number(b.monthly_limit);
      return {
        id: b.id,
        category: b.category,
        limit,
        spent,
        remaining: fromCents(toCents(limit) - toCents(spent)),
        pct: limit > 0 ? spent / limit : 0,
        status: budgetStatusKind(spent, limit),
      };
    })
    .sort((a, b) => a.category.localeCompare(b.category));
}

export type BudgetTotals = { limit: number; spent: number; remaining: number; unbudgetedSpending: number };

/** Totals across all budgets. `remaining` never counts overspending in one category as savings in another. */
export function budgetTotals(statuses: BudgetStatus[], summary: MonthSummary): BudgetTotals {
  const budgeted = new Set(statuses.map((s) => s.category));
  const unbudgeted = summary.byCategory.filter((c) => !budgeted.has(c.category)).map((c) => c.amount);
  return {
    limit: fromCents(sumCents(statuses.map((s) => s.limit))),
    spent: fromCents(sumCents(statuses.map((s) => s.spent))),
    remaining: fromCents(sumCents(statuses.map((s) => Math.max(0, s.remaining)))),
    unbudgetedSpending: fromCents(sumCents(unbudgeted)),
  };
}

// ---------- goals ----------

export type GoalProjection = {
  saved: number;
  remaining: number;
  pct: number; // 0..1
  complete: boolean;
  monthsLeft: number | null; // until target date
  requiredMonthly: number | null; // to hit target date
  contribution: number; // planned per month
  monthsToGoal: number | null; // at planned contribution
  projectedDate: string | null;
  status: "complete" | "on-track" | "behind" | "no-plan" | "past-due";
};

export function projectGoal(goal: Goal, today: string, extraMonthly = 0): GoalProjection {
  const target = toCents(goal.target_amount);
  const savedC = Math.min(toCents(goal.current_amount), target);
  const remainingC = Math.max(0, target - toCents(goal.current_amount));
  const contribution = round2((Number(goal.monthly_contribution) || 0) + extraMonthly);
  const pct = target > 0 ? savedC / target : 0;

  if (remainingC === 0) {
    return {
      saved: fromCents(savedC), remaining: 0, pct: 1, complete: true, monthsLeft: null,
      requiredMonthly: 0, contribution, monthsToGoal: 0, projectedDate: today, status: "complete",
    };
  }

  const monthsLeft = goal.target_date ? monthsBetween(today, goal.target_date) : null;
  const requiredMonthly =
    monthsLeft === null ? null : monthsLeft <= 0 ? fromCents(remainingC) : round2(fromCents(remainingC) / monthsLeft);
  const monthsToGoal = contribution > 0 ? fromCents(remainingC) / contribution : null;
  const projectedDate = monthsToGoal === null ? null : addMonthsToDate(today, monthsToGoal);

  let status: GoalProjection["status"];
  if (monthsLeft !== null && monthsLeft <= 0) status = "past-due";
  else if (monthsToGoal === null) status = "no-plan";
  else if (goal.target_date && projectedDate && projectedDate > goal.target_date) status = "behind";
  else status = "on-track";

  return {
    saved: fromCents(savedC), remaining: fromCents(remainingC), pct, complete: false, monthsLeft,
    requiredMonthly, contribution, monthsToGoal, projectedDate, status,
  };
}

/** Points for a goal's projected savings curve (month index → saved amount). */
export function goalCurve(goal: Goal, extraMonthly = 0, maxMonths = 60): { month: number; saved: number }[] {
  const target = Number(goal.target_amount);
  const start = Number(goal.current_amount);
  const per = (Number(goal.monthly_contribution) || 0) + extraMonthly;
  const pts: { month: number; saved: number }[] = [];
  for (let m = 0; m <= maxMonths; m++) {
    const saved = Math.min(target, round2(start + per * m));
    pts.push({ month: m, saved });
    if (saved >= target) break;
  }
  return pts;
}

/** Net worth projection, assuming the average monthly net continues. */
export function netWorthProjection(netWorth: number, avgNet: number, months = 12, startMonth: string) {
  const pts: { month: string; netWorth: number }[] = [];
  for (let m = 0; m <= months; m++) {
    pts.push({ month: addMonths(startMonth, m), netWorth: fromCents(toCents(netWorth) + toCents(avgNet) * m) });
  }
  return pts;
}

/**
 * Spending so far this month vs. what was typically spent by the same day of the month
 * in the last `lookback` complete months with activity. Avoids "pace" errors from rent on day 1.
 */
export function spendingPace(txns: Transaction[], today: string, lookback = 3) {
  const month = monthKey(today);
  const day = Number(today.slice(8, 10));
  const byDay = (m: string) =>
    txns.reduce((s, t) => (t.type === "expense" && monthKey(t.date) === m && Number(t.date.slice(8, 10)) <= day ? s + toCents(t.amount) : s), 0);
  const past: number[] = [];
  for (let i = 1; i <= 12 && past.length < lookback; i++) {
    const m = addMonths(month, -i);
    if (monthSummary(txns, m).expenses > 0) past.push(byDay(m));
  }
  if (past.length === 0) return null;
  const typical = Math.round(past.reduce((a, b) => a + b, 0) / past.length);
  return { soFar: fromCents(byDay(month)), typicalByNow: fromCents(typical), months: past.length };
}
