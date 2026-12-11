/**
 * "Can I Buy This?" — explains how a potential purchase affects the user's
 * budget, accounts, rest-of-month coverage, emergency cushion and goals.
 */
import {
  accountBalances,
  balanceTotals,
  budgetStatuses,
  fromCents,
  isLiability,
  monthKey,
  monthSummary,
  monthlyAverage,
  projectGoal,
  toCents,
  type MonthlyAverage,
} from "./finance";
import { addDays, dueThisMonthByCategory, upcoming, type DueItem } from "./bills";
import type { Account, Bill, Budget, Goal, Transaction } from "./types";

export type Severity = "good" | "caution" | "bad" | "info";
export type Reason = { severity: Severity; title: string; detail: string };

export type Verdict = "comfortable" | "tradeoffs" | "stretch" | "not-now";

export const VERDICT_TEXT: Record<Verdict, { label: string; summary: string }> = {
  comfortable: { label: "Fits comfortably", summary: "This purchase fits inside your current plan." },
  tradeoffs: { label: "Fits, with tradeoffs", summary: "You can make it work, but something else gives a little." },
  stretch: { label: "A stretch", summary: "Several parts of your plan would feel this purchase." },
  "not-now": { label: "Not a good fit right now", summary: "This would put essential money at risk." },
};

export type PurchaseInput = {
  name: string;
  cost: number;
  category: string;
  accountId: string | null;
};

export type PurchaseData = {
  accounts: Account[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  emergencyMonthsTarget: number;
  today: string;
  bills?: Bill[];
};

export type GoalImpact = {
  id: string;
  name: string;
  contribution: number;
  delayWeeks: number | null; // null when the goal has no monthly contribution
  projectedDate: string | null;
};

export type PurchaseEvaluation = {
  verdict: Verdict;
  reasons: Reason[];
  cost: number;
  average: MonthlyAverage;
  budget: {
    hasBudget: boolean;
    limit: number;
    spent: number;
    remainingBefore: number;
    remainingAfter: number;
    plannedPortion: number; // part of the cost already covered by this budget
    unplannedPortion: number; // part beyond the budget (or all of it with no budget)
  };
  account: {
    name: string | null;
    isCredit: boolean;
    before: number;
    after: number;
    insufficient: boolean;
  } | null;
  coverage: {
    liquidBefore: number;
    liquidAfter: number;
    plannedSpendingBefore: number;
    plannedSpendingAfter: number;
    bufferBefore: number; // liquid cash minus what's still planned this month
    bufferAfter: number;
    billsDue: number; // bills due from today to month end (overdue included)
    billsSoon: DueItem[]; // bills due in the next 14 days
  };
  emergency: {
    targetMonths: number;
    monthsBefore: number | null;
    monthsAfter: number | null;
  };
  goals: GoalImpact[];
  context: {
    hoursOfWork: number | null;
    shareOfMonthlySavings: number | null; // cost / avg monthly net (if positive)
    shareOfMonthlyIncome: number | null;
  };
  plan: { monthsToSave: number | null; monthlySetAside: number | null };
};

const money = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

export function evaluatePurchase(input: PurchaseInput, data: PurchaseData): PurchaseEvaluation {
  const costC = toCents(input.cost);
  const cost = fromCents(costC);
  const month = monthKey(data.today);
  const reasons: Reason[] = [];

  const balances = accountBalances(data.accounts, data.transactions);
  const totals = balanceTotals(data.accounts, balances);
  const average = monthlyAverage(data.transactions, month);
  const statuses = budgetStatuses(data.budgets, data.transactions, month);

  // ----- 1. Budget -----
  const st = statuses.find((s) => s.category === input.category);
  const remainingBeforeC = st ? toCents(st.remaining) : 0;
  const plannedC = st ? Math.min(costC, Math.max(0, remainingBeforeC)) : 0;
  const unplannedC = costC - plannedC;
  const budget = {
    hasBudget: Boolean(st),
    limit: st?.limit ?? 0,
    spent: st?.spent ?? 0,
    remainingBefore: fromCents(remainingBeforeC),
    remainingAfter: fromCents(remainingBeforeC - costC),
    plannedPortion: fromCents(plannedC),
    unplannedPortion: fromCents(unplannedC),
  };
  if (!st) {
    reasons.push({
      severity: "caution",
      title: `No ${input.category} budget`,
      detail: `You haven't set a monthly budget for ${input.category}, so the full ${money(cost)} is unplanned spending.`,
    });
  } else if (unplannedC === 0) {
    reasons.push({
      severity: "good",
      title: "Within your budget",
      detail: `You have ${money(budget.remainingBefore)} left in ${input.category} this month; ${money(
        budget.remainingAfter,
      )} would remain afterwards.`,
    });
  } else {
    reasons.push({
      severity: "caution",
      title: `Over your ${input.category} budget`,
      detail:
        remainingBeforeC > 0
          ? `Only ${money(budget.remainingBefore)} is left in ${input.category}; this would put you ${money(
              fromCents(unplannedC),
            )} over.`
          : `${input.category} is already ${remainingBeforeC < 0 ? `${money(-budget.remainingBefore)} over` : "fully used"} this month, so the whole purchase is unplanned.`,
    });
  }

  // ----- 2. Paying account -----
  const acct = data.accounts.find((a) => a.id === input.accountId) ?? null;
  let account: PurchaseEvaluation["account"] = null;
  if (acct) {
    const credit = isLiability(acct);
    const beforeC = toCents(balances[acct.id] ?? 0);
    const afterC = credit ? beforeC + costC : beforeC - costC;
    account = {
      name: acct.name,
      isCredit: credit,
      before: fromCents(beforeC),
      after: fromCents(afterC),
      insufficient: !credit && afterC < 0,
    };
    if (account.insufficient) {
      reasons.push({
        severity: "bad",
        title: `Not enough in ${acct.name}`,
        detail: `${acct.name} has ${money(account.before)}; paying ${money(cost)} would overdraw it by ${money(-account.after)}.`,
      });
    } else if (credit) {
      reasons.push({
        severity: "info",
        title: "Paid by credit card",
        detail: `Your ${acct.name} balance owed would go from ${money(account.before)} to ${money(
          account.after,
        )}. It still has to be paid from cash, so it's counted against your cash below. Carrying it past the due date means interest.`,
      });
    }
  }

  // ----- 3. Rest-of-month coverage -----
  // Money still committed this month, per category = the larger of what's left in its budget and the bills
  // still due in it (rent is usually inside the Housing budget, so it isn't counted twice).
  // Bills in categories without a budget are added on top.
  const bills = data.bills ?? [];
  const billsDue = dueThisMonthByCategory(bills, data.today);
  const billsDueC = Object.values(billsDue).reduce((a, b) => a + b, 0);
  const committed = (remainingFor: (cat: string, remC: number) => number) => {
    let c = 0;
    for (const b of statuses) c += Math.max(Math.max(0, remainingFor(b.category, toCents(b.remaining))), billsDue[b.category] ?? 0);
    for (const [cat, due] of Object.entries(billsDue)) if (!statuses.some((b) => b.category === cat)) c += due;
    return c;
  };
  const plannedBeforeC = committed((_, r) => r);
  // The purchase uses up part of its own category's remaining budget (no double counting).
  const plannedAfterC = committed((cat, r) => (cat === input.category ? r - plannedC : r));
  const liquidBeforeC = toCents(totals.liquid);
  const liquidAfterC = liquidBeforeC - costC; // credit purchases still need cash later
  const bufferBeforeC = liquidBeforeC - plannedBeforeC;
  const bufferAfterC = liquidAfterC - plannedAfterC;
  const coverage = {
    liquidBefore: fromCents(liquidBeforeC),
    liquidAfter: fromCents(liquidAfterC),
    plannedSpendingBefore: fromCents(plannedBeforeC),
    plannedSpendingAfter: fromCents(plannedAfterC),
    bufferBefore: fromCents(bufferBeforeC),
    bufferAfter: fromCents(bufferAfterC),
    billsDue: fromCents(billsDueC),
    billsSoon: upcoming(bills, data.today, addDays(data.today, 14)),
  };
  // A bill due soon from the same account this purchase comes out of.
  if (acct && account && !account.isCredit) {
    const clash = coverage.billsSoon.filter((i) => i.bill.account_id === acct.id);
    const clashC = clash.reduce((s, i) => s + toCents(i.bill.amount), 0);
    if (clash.length && toCents(account.after) < clashC && !account.insufficient) {
      reasons.push({
        severity: "bad",
        title: `Bills due soon from ${acct.name}`,
        detail: `${clash.map((i) => `${i.bill.name} (${money(i.bill.amount)}, ${i.overdue ? "overdue" : i.date.slice(5).replace("-", "/")})`).join(", ")} ${clash.length === 1 ? "is" : "are"} paid from ${acct.name}. After this purchase it would have ${money(account.after)}, not enough to cover ${money(fromCents(clashC))}.`,
      });
    }
  }
  if (bufferAfterC < 0) {
    reasons.push({
      severity: "bad",
      title: "Can't cover the rest of the month",
      detail: `After this purchase you'd have ${money(coverage.liquidAfter)} in cash but ${money(
        coverage.plannedSpendingAfter,
      )} still planned for this month's budgets${billsDueC > 0 ? " and bills" : ""} — a shortfall of ${money(-coverage.bufferAfter)}.`,
    });
  } else if (unplannedC === 0) {
    reasons.push({
      severity: "good",
      title: "Already part of your plan",
      detail: `Because it fits in your ${input.category} budget, your cash cushion after planned spending stays at ${money(
        coverage.bufferAfter,
      )}.`,
    });
  } else {
    reasons.push({
      severity: average.expenses > 0 && bufferAfterC < toCents(average.expenses) * 0.25 ? "caution" : "good",
      title: "Rest of month still covered",
      detail: `After covering what's left in your budgets${billsDueC > 0 ? ` and ${money(fromCents(billsDueC))} in bills due this month` : ""}, your cushion drops from ${money(coverage.bufferBefore)} to ${money(
        coverage.bufferAfter,
      )}.`,
    });
  }

  // ----- 4. Emergency cushion -----
  const target = Number(data.emergencyMonthsTarget) || 0;
  const monthsOf = (c: number) => (average.expenses > 0 ? c / toCents(average.expenses) : null);
  const emergency = {
    targetMonths: target,
    monthsBefore: monthsOf(liquidBeforeC),
    monthsAfter: monthsOf(liquidAfterC),
  };
  if (emergency.monthsBefore !== null && emergency.monthsAfter !== null) {
    const b = emergency.monthsBefore;
    const a = emergency.monthsAfter;
    if (a < 1 && b >= 1) {
      reasons.push({
        severity: "bad",
        title: "Emergency cushion drops below one month",
        detail: `Your cash would cover ${a.toFixed(1)} months of typical expenses (down from ${b.toFixed(1)}).`,
      });
    } else if (target > 0 && a < target && b >= target) {
      reasons.push({
        severity: "caution",
        title: "Falls below your emergency target",
        detail: `Cash would cover ${a.toFixed(1)} months of expenses, under your ${target}-month target (now ${b.toFixed(1)}).`,
      });
    } else if (target > 0 && b < target) {
      reasons.push({
        severity: unplannedC > 0 ? "caution" : "info",
        title: "Emergency fund still building",
        detail: `You have about ${b.toFixed(1)} months of expenses in cash (target: ${target}). This would make it ${a.toFixed(1)}.`,
      });
    } else {
      reasons.push({
        severity: "good",
        title: "Emergency cushion intact",
        detail: `Cash would still cover ${a.toFixed(1)} months of typical expenses (target: ${target}).`,
      });
    }
  }

  // ----- 5. Goals -----
  const goals: GoalImpact[] = data.goals
    .map((g) => ({ g, p: projectGoal(g, data.today) }))
    .filter(({ p }) => !p.complete)
    .map(({ g, p }) => ({
      id: g.id,
      name: g.name,
      contribution: p.contribution,
      delayWeeks: p.contribution > 0 ? (fromCents(unplannedC) / p.contribution) * 4.345 : null,
      projectedDate: p.projectedDate,
    }));
  if (unplannedC > 0) {
    const delayed = goals.filter((g) => g.delayWeeks !== null);
    if (delayed.length > 0) {
      const worst = delayed.reduce((a, b) => ((a.delayWeeks ?? 0) > (b.delayWeeks ?? 0) ? a : b));
      const weeks = worst.delayWeeks ?? 0;
      reasons.push({
        severity: weeks > 4.35 ? "caution" : "info",
        title: "Slows down your goals",
        detail: `The unplanned ${money(fromCents(unplannedC))} is money that would otherwise go to savings. Taken from "${
          worst.name
        }", it would push that goal back about ${formatWeeks(weeks)}.`,
      });
    }
  } else if (goals.length > 0) {
    reasons.push({ severity: "good", title: "Goals unaffected", detail: "Since it's budgeted money, your savings plan doesn't change." });
  }

  // ----- 6. Context -----
  const hourly = average.income > 0 ? average.income / 173.33 : 0; // ~40h × 52 / 12
  const context = {
    hoursOfWork: hourly > 0 ? cost / hourly : null,
    shareOfMonthlySavings: average.net > 0 ? cost / average.net : null,
    shareOfMonthlyIncome: average.income > 0 ? cost / average.income : null,
  };
  if (context.shareOfMonthlySavings !== null && context.shareOfMonthlySavings > 1 && unplannedC > 0) {
    reasons.push({
      severity: "caution",
      title: "More than a month of savings",
      detail: `This costs ${context.shareOfMonthlySavings.toFixed(1)}× what you typically save in a month (${money(average.net)}).`,
    });
  } else if (average.basis !== "none" && average.net <= 0 && unplannedC > 0) {
    reasons.push({
      severity: "caution",
      title: "You're not saving each month yet",
      detail: `On average you spend ${money(average.expenses)} against ${money(
        average.income,
      )} of income, so unplanned purchases come out of existing savings.`,
    });
  }
  if (average.basis !== "complete") {
    reasons.push({
      severity: "info",
      title: "Limited history",
      detail:
        average.basis === "none"
          ? "Add some income and expenses so DollarIQ can estimate your typical month."
          : "Estimates use only this month's data so far; they'll get more accurate after a full month.",
    });
  }

  // ----- 7. Plan to make it fit -----
  let plan: PurchaseEvaluation["plan"] = { monthsToSave: null, monthlySetAside: null };
  if (unplannedC > 0 && average.net > 0) {
    const months = Math.max(1, Math.ceil(fromCents(unplannedC) / average.net));
    plan = { monthsToSave: months, monthlySetAside: fromCents(Math.ceil(unplannedC / months)) };
  }

  // ----- Verdict -----
  const bad = reasons.filter((r) => r.severity === "bad").length;
  const caution = reasons.filter((r) => r.severity === "caution").length;
  const verdict: Verdict = bad > 0 ? "not-now" : caution >= 2 ? "stretch" : caution === 1 ? "tradeoffs" : "comfortable";

  const order: Record<Severity, number> = { bad: 0, caution: 1, good: 2, info: 3 };
  reasons.sort((a, b) => order[a.severity] - order[b.severity]);

  return { verdict, reasons, cost, average, budget, account, coverage, emergency, goals, context, plan };
}

export function formatWeeks(weeks: number): string {
  if (weeks < 1) return "less than a week";
  if (weeks < 8.5) return `${Math.round(weeks)} week${Math.round(weeks) === 1 ? "" : "s"}`;
  const months = weeks / 4.345;
  return `${months.toFixed(1)} months`;
}

/** Spending by month for a quick "is this unusual for me" check — used by the UI. */
export function categoryMonthSpend(txns: Transaction[], category: string, month: string): number {
  return monthSummary(txns, month).byCategory.find((c) => c.category === category)?.amount ?? 0;
}
