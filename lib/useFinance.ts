"use client";

import { useMemo } from "react";
import { useData } from "./data";
import {
  accountBalances,
  balanceTotals,
  budgetStatuses,
  budgetTotals,
  monthKey,
  monthSummary,
  monthlyAverage,
  todayISO,
} from "./finance";

/** Numbers derived from the user's data for the current month. Recomputed whenever data changes. */
export function useFinance() {
  const data = useData();
  return useMemo(() => {
    const today = todayISO();
    const month = monthKey(today);
    const balances = accountBalances(data.accounts, data.transactions);
    const totals = balanceTotals(data.accounts, balances);
    const summary = monthSummary(data.transactions, month);
    const statuses = budgetStatuses(data.budgets, data.transactions, month);
    const budget = budgetTotals(statuses, summary);
    const average = monthlyAverage(data.transactions, month);
    return { today, month, balances, totals, summary, statuses, budget, average };
  }, [data.accounts, data.transactions, data.budgets]);
}
