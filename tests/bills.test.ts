import { describe, expect, it } from "vitest";
import { billTotals, dueDatesThrough, dueThisMonthByCategory, monthlyEquivalent, nextDueAfter, upcoming } from "../lib/bills";
import type { Bill } from "../lib/types";

const bill = (p: Partial<Bill>): Bill => ({
  id: p.name ?? "b", name: "Bill", amount: 10, category: "Other", frequency: "monthly", next_due: "2026-12-01", account_id: null, autopay: false, ...p,
});

describe("bill dates", () => {
  it("moves monthly bills to the same day next month, clamping short months", () => {
    expect(nextDueAfter("2026-12-15", "monthly")).toBe("2027-01-15");
    expect(nextDueAfter("2027-01-31", "monthly")).toBe("2027-02-28");
    // The original day comes back after a short month
    expect(dueDatesThrough(bill({ next_due: "2027-01-31" }), "2027-03-31")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("handles weekly, biweekly, quarterly and yearly", () => {
    expect(nextDueAfter("2026-12-28", "weekly")).toBe("2027-01-04");
    expect(nextDueAfter("2026-12-28", "biweekly")).toBe("2027-01-11");
    expect(nextDueAfter("2026-11-30", "quarterly")).toBe("2027-02-28");
    expect(nextDueAfter("2028-02-29", "yearly")).toBe("2029-02-28");
  });
});

describe("bill totals", () => {
  it("converts any frequency to a monthly amount", () => {
    expect(monthlyEquivalent({ amount: 120, frequency: "yearly" })).toBe(10);
    expect(monthlyEquivalent({ amount: 10, frequency: "weekly" })).toBe(43.33); // 10 × 52 ÷ 12
    expect(monthlyEquivalent({ amount: 300, frequency: "quarterly" })).toBe(100);
    const t = billTotals([bill({ amount: 900, frequency: "monthly" }), bill({ amount: 120, frequency: "yearly" })]);
    expect(t.monthly).toBe(910);
    expect(t.setAside).toBe(10);
  });
  it("lists what's due, overdue first, and totals it by category for the rest of the month", () => {
    const bills = [
      bill({ name: "Rent", amount: 900, category: "Housing", next_due: "2027-01-01" }),
      bill({ name: "Phone", amount: 45, category: "Utilities", next_due: "2026-12-20" }),
      bill({ name: "Gym", amount: 10, category: "Health", frequency: "weekly", next_due: "2026-12-08" }),
    ];
    const list = upcoming(bills, "2026-12-11", "2026-12-31");
    expect(list.map((i) => `${i.bill.name} ${i.date} ${i.overdue}`)).toEqual([
      "Gym 2026-12-08 true", "Gym 2026-12-15 false", "Phone 2026-12-20 false", "Gym 2026-12-22 false", "Gym 2026-12-29 false",
    ]);
    expect(dueThisMonthByCategory(bills, "2026-12-11")).toEqual({ Health: 4000, Utilities: 4500 }); // cents; rent is next month
  });
});
