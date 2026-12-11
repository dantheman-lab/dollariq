"use client";

import { useState } from "react";
import { useData } from "@/lib/data";
import { todayISO } from "@/lib/finance";
import { SAMPLE_ACCOUNTS, SAMPLE_BUDGETS, SAMPLE_GROCERIES, sampleBills, sampleGoals, sampleTransactions } from "@/lib/sampleData";

/** Adds a realistic sample data set to the signed-in user's account. */
export function useSampleData() {
  const { createMany, budgets, billsMissing, reload } = useData();
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    try {
      const today = todayISO();
      const accts = await createMany("accounts", SAMPLE_ACCOUNTS);
      const id = (type: string) => accts.find((a) => a.type === type)!.id;
      await createMany("transactions", sampleTransactions(today, { checking: id("checking"), savings: id("savings"), credit: id("credit"), cash: id("cash") }));
      const have = new Set(budgets.map((b) => b.category));
      await createMany("budgets", SAMPLE_BUDGETS.filter((b) => !have.has(b.category)));
      await createMany("goals", sampleGoals(today));
      await createMany("grocery_items", SAMPLE_GROCERIES);
      // Bills need migration 003; without it, the rest of the sample data still loads.
      if (!billsMissing) await createMany("bills", sampleBills(today, { checking: id("checking"), credit: id("credit") }));
    } finally {
      await reload();
      setBusy(false);
    }
  }
  return { load, busy };
}
