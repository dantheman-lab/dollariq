import { describe, expect, it } from "vitest";
import {
  accountBalances,
  addMonths,
  addMonthsToDate,
  balanceTotals,
  budgetStatuses,
  budgetTotals,
  monthSummary,
  monthlyAverage,
  projectGoal,
} from "../lib/finance";
import { evaluatePurchase } from "../lib/evaluate";
import type { Account, Bill, Budget, Goal, Transaction } from "../lib/types";

let n = 0;
const tx = (p: Partial<Transaction>): Transaction => ({
  id: `t${n++}`,
  type: "expense",
  amount: 0,
  category: "Other",
  description: "",
  date: "2026-12-01",
  account_id: null,
  to_account_id: null,
  ...p,
});

const accounts: Account[] = [
  { id: "chk", name: "Checking", type: "checking", starting_balance: 1000 },
  { id: "sav", name: "Savings", type: "savings", starting_balance: 2000 },
  { id: "cc", name: "Visa", type: "credit", starting_balance: 100 },
];

describe("dates", () => {
  it("shifts month keys across years", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });
  it("adds fractional months to a date", () => {
    expect(addMonthsToDate("2026-01-15", 2)).toBe("2026-03-15");
    expect(addMonthsToDate("2026-01-15", 0.5)).toBe("2026-01-30");
  });
});

describe("account balances", () => {
  it("applies income, expenses, and transfers (including credit cards)", () => {
    const txns = [
      tx({ type: "income", amount: 500, account_id: "chk" }),
      tx({ type: "expense", amount: 0.1, account_id: "chk" }),
      tx({ type: "expense", amount: 0.2, account_id: "chk" }),
      tx({ type: "expense", amount: 50, account_id: "cc" }), // owed goes up
      tx({ type: "transfer", amount: 120, account_id: "chk", to_account_id: "cc" }), // pay card
      tx({ type: "transfer", amount: 200, account_id: "chk", to_account_id: "sav" }),
    ];
    const b = accountBalances(accounts, txns);
    expect(b.chk).toBe(1179.7); // 1000 + 500 - 0.3 - 120 - 200 (no float drift)
    expect(b.sav).toBe(2200);
    expect(b.cc).toBe(30); // 100 + 50 - 120
    const t = balanceTotals(accounts, b);
    expect(t.assets).toBe(3379.7);
    expect(t.liabilities).toBe(30);
    expect(t.netWorth).toBe(3349.7);
    expect(t.liquid).toBe(3379.7);
  });
  it("ignores transactions for deleted accounts", () => {
    const b = accountBalances(accounts, [tx({ type: "expense", amount: 10, account_id: "gone" })]);
    expect(b.chk).toBe(1000);
  });
});

describe("monthly summaries and budgets", () => {
  const txns = [
    tx({ type: "income", amount: 3000, date: "2026-12-01" }),
    tx({ amount: 250.55, category: "Groceries", date: "2026-12-03" }),
    tx({ amount: 49.45, category: "Groceries", date: "2026-12-04" }),
    tx({ amount: 120, category: "Dining", date: "2026-12-05" }),
    tx({ amount: 999, category: "Dining", date: "2026-11-30" }), // other month
    tx({ type: "transfer", amount: 500, date: "2026-12-02" }), // not spending
  ];
  it("totals a month and excludes transfers", () => {
    const s = monthSummary(txns, "2026-12");
    expect(s.income).toBe(3000);
    expect(s.expenses).toBe(420);
    expect(s.net).toBe(2580);
    expect(s.byCategory[0]).toEqual({ category: "Groceries", amount: 300 });
  });
  it("computes budget status", () => {
    const budgets: Budget[] = [
      { id: "b1", category: "Groceries", monthly_limit: 350 },
      { id: "b2", category: "Dining", monthly_limit: 100 },
      { id: "b3", category: "Fun", monthly_limit: 50 },
    ];
    const st = budgetStatuses(budgets, txns, "2026-12");
    const g = st.find((s) => s.category === "Groceries")!;
    expect(g.remaining).toBe(50);
    expect(g.status).toBe("warning"); // 85.7%
    const d = st.find((s) => s.category === "Dining")!;
    expect(d.remaining).toBe(-20);
    expect(d.status).toBe("over");
    expect(st.find((s) => s.category === "Fun")!.status).toBe("ok");
    const totals = budgetTotals(st, monthSummary(txns, "2026-12"));
    expect(totals.limit).toBe(500);
    expect(totals.remaining).toBe(100); // 50 + 0 (over doesn't go negative) + 50
  });
});

describe("monthly average", () => {
  it("uses complete months with data", () => {
    const txns = [
      tx({ type: "income", amount: 3000, date: "2026-10-01" }),
      tx({ amount: 2000, date: "2026-10-10" }),
      tx({ type: "income", amount: 3200, date: "2026-11-01" }),
      tx({ amount: 2600, date: "2026-11-10" }),
      tx({ amount: 5000, date: "2026-12-02" }), // current month ignored
    ];
    const a = monthlyAverage(txns, "2026-12");
    expect(a.basis).toBe("complete");
    expect(a.monthsUsed).toBe(2);
    expect(a.income).toBe(3100);
    expect(a.expenses).toBe(2300);
    expect(a.net).toBe(800);
  });
  it("falls back to the current month for new users", () => {
    const a = monthlyAverage([tx({ type: "income", amount: 100, date: "2026-12-01" })], "2026-12");
    expect(a.basis).toBe("current");
    expect(monthlyAverage([], "2026-12").basis).toBe("none");
  });
});

describe("goal projections", () => {
  const goal: Goal = {
    id: "g",
    name: "Laptop",
    target_amount: 1200,
    current_amount: 200,
    target_date: "2027-12-06",
    monthly_contribution: 100,
  };
  it("projects time to goal and on-track status", () => {
    const p = projectGoal(goal, "2026-12-06");
    expect(p.remaining).toBe(1000);
    expect(p.monthsToGoal).toBe(10);
    expect(p.projectedDate).toBe("2027-10-06");
    expect(p.status).toBe("on-track");
    expect(p.requiredMonthly).toBeCloseTo(83.33, 1);
  });
  it("detects behind schedule and what-if extra savings", () => {
    const slow = { ...goal, monthly_contribution: 50 };
    expect(projectGoal(slow, "2026-12-06").status).toBe("behind");
    const p = projectGoal(slow, "2026-12-06", 50);
    expect(p.monthsToGoal).toBe(10);
    expect(p.status).toBe("on-track");
  });
  it("handles complete and no-plan goals", () => {
    expect(projectGoal({ ...goal, current_amount: 1500 }, "2026-12-06").status).toBe("complete");
    expect(projectGoal({ ...goal, monthly_contribution: null }, "2026-12-06").status).toBe("no-plan");
  });
});

describe("purchase evaluation", () => {
  const history = [
    tx({ type: "income", amount: 3000, date: "2026-11-01", account_id: "chk" }),
    tx({ amount: 2000, date: "2026-11-05", category: "Housing", account_id: "chk" }),
  ];
  const budgets: Budget[] = [
    { id: "b1", category: "Shopping", monthly_limit: 200 },
    { id: "b2", category: "Groceries", monthly_limit: 300 },
  ];
  const goals: Goal[] = [
    { id: "g", name: "Trip", target_amount: 1000, current_amount: 0, target_date: null, monthly_contribution: 250 },
  ];
  const base = {
    accounts,
    transactions: history,
    budgets,
    goals,
    emergencyMonthsTarget: 1,
    today: "2026-12-06",
  };
  // Balances: checking 2000, savings 2000 → liquid 4000. Avg expenses 2000/mo.

  it("treats an in-budget purchase as already planned", () => {
    const e = evaluatePurchase({ name: "Shoes", cost: 150, category: "Shopping", accountId: "chk" }, base);
    expect(e.budget.unplannedPortion).toBe(0);
    expect(e.budget.remainingAfter).toBe(50);
    expect(e.coverage.bufferAfter).toBe(e.coverage.bufferBefore);
    expect(e.account?.after).toBe(1850);
    expect(e.verdict).toBe("comfortable");
  });

  it("splits an over-budget purchase into planned and unplanned parts", () => {
    const e = evaluatePurchase({ name: "Jacket", cost: 450, category: "Shopping", accountId: "chk" }, base);
    expect(e.budget.plannedPortion).toBe(200);
    expect(e.budget.unplannedPortion).toBe(250);
    expect(e.coverage.bufferBefore).toBe(3500); // 4000 − 500 planned
    expect(e.coverage.bufferAfter).toBe(3250); // only the unplanned 250 reduces it
    expect(e.goals[0].delayWeeks).toBeCloseTo(4.345, 2); // 250 / 250 per month = 1 month
    expect(e.verdict).not.toBe("comfortable");
  });

  it("flags overdrafts and month shortfalls", () => {
    const e = evaluatePurchase({ name: "TV", cost: 3800, category: "Shopping", accountId: "chk" }, base);
    expect(e.account?.insufficient).toBe(true);
    expect(e.coverage.bufferAfter).toBeLessThan(0);
    expect(e.verdict).toBe("not-now");
  });

  it("counts bills due this month without double counting budgeted ones", () => {
    const bill = (p: Partial<Bill>): Bill => ({ id: p.name!, name: "x", amount: 0, category: "Other", frequency: "monthly", next_due: "2026-12-20", account_id: "chk", autopay: false, ...p });
    // Groceries bill ($100) fits inside the $300 Groceries budget → still $300 committed there.
    // Phone ($60, no Utilities budget) adds on top. Rent is due next month, so it doesn't count yet.
    const bills = [
      bill({ name: "Meal kit", amount: 100, category: "Groceries" }),
      bill({ name: "Phone", amount: 60, category: "Utilities" }),
      bill({ name: "Rent", amount: 2000, category: "Housing", next_due: "2027-01-01" }),
    ];
    const e = evaluatePurchase({ name: "Shoes", cost: 150, category: "Shopping", accountId: "chk" }, { ...base, bills });
    expect(e.coverage.billsDue).toBe(160);
    expect(e.coverage.bufferBefore).toBe(3440); // 4000 − (200 + 300 + 60)
    expect(e.coverage.bufferAfter).toBe(3440); // in-budget purchase: unchanged
  });

  it("warns when a bill due soon comes from the account the purchase empties", () => {
    const rent = { id: "r", name: "Rent", amount: 1900, category: "Housing", frequency: "monthly" as const, next_due: "2026-12-10", account_id: "chk", autopay: true };
    const e = evaluatePurchase({ name: "Bike", cost: 300, category: "Shopping", accountId: "chk" }, { ...base, bills: [rent] });
    expect(e.reasons.some((r) => r.severity === "bad" && /Bills due soon from/.test(r.title))).toBe(true);
    expect(e.verdict).toBe("not-now");
  });

  it("raises credit card balance owed instead of lowering it", () => {
    const e = evaluatePurchase({ name: "Headphones", cost: 100, category: "Shopping", accountId: "cc" }, base);
    expect(e.account?.isCredit).toBe(true);
    expect(e.account?.before).toBe(100);
    expect(e.account?.after).toBe(200);
  });

  it("suggests a savings plan for unplanned purchases", () => {
    const e = evaluatePurchase({ name: "Bike", cost: 2400, category: "Travel", accountId: "sav" }, base);
    // no Travel budget → fully unplanned; avg net 1000/mo → 3 months
    expect(e.budget.hasBudget).toBe(false);
    expect(e.plan.monthsToSave).toBe(3);
    expect(e.plan.monthlySetAside).toBe(800);
  });
});

import { spendingPace } from "../lib/finance";
describe("spending pace", () => {
  it("compares with spending by the same day in past months (rent on day 1 isn't extrapolated)", () => {
    const txns = [
      tx({ amount: 1000, date: "2026-11-01", category: "Housing" }),
      tx({ amount: 100, date: "2026-11-04" }),
      tx({ amount: 500, date: "2026-11-20" }), // after day 6, excluded
      tx({ amount: 1000, date: "2026-12-01", category: "Housing" }),
      tx({ amount: 160, date: "2026-12-05" }),
    ];
    const p = spendingPace(txns, "2026-12-06")!;
    expect(p.typicalByNow).toBe(1100);
    expect(p.soFar).toBe(1160);
  });
});

import { sampleTransactions, SAMPLE_ACCOUNTS } from "../lib/sampleData";
describe("sample data", () => {
  it("never leaves the credit card overpaid", () => {
    const ids = { checking: "chk", savings: "sav", credit: "cc", cash: "cash" };
    const accts = SAMPLE_ACCOUNTS.map((a) => ({ ...a, id: ids[a.type as keyof typeof ids] }));
    for (const today of ["2026-12-06", "2026-12-28", "2027-03-15"]) {
      const b = accountBalances(accts, sampleTransactions(today, ids).map((t, i) => ({ ...t, id: String(i) })));
      expect(b.cc).toBeGreaterThanOrEqual(0);
      expect(b.chk).toBeGreaterThan(0);
      expect(b.cash).toBeGreaterThanOrEqual(0);
    }
  });
});
