/**
 * Recurring bills: date math and totals (pure, unit tested).
 * A bill stores only its NEXT due date; paying it moves that date forward one period.
 */
import { fromCents, toCents } from "./finance";
import type { Bill, BillFrequency } from "./types";

export const FREQUENCIES: { key: BillFrequency; label: string; perYear: number }[] = [
  { key: "weekly", label: "Weekly", perYear: 52 },
  { key: "biweekly", label: "Every 2 weeks", perYear: 26 },
  { key: "monthly", label: "Monthly", perYear: 12 },
  { key: "quarterly", label: "Every 3 months", perYear: 4 },
  { key: "yearly", label: "Yearly", perYear: 1 },
];

const parse = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return { y, m, day };
};
const fmt = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Add whole months, keeping the day of month (Jan 31 → Feb 28 → Mar 31 is not possible from Feb 28, so the original day is passed in). */
export function addMonths(date: string, months: number, preferredDay?: number): string {
  const { y, m, day } = parse(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fmt(ny, nm, Math.min(preferredDay ?? day, daysIn(ny, nm)));
}

export function addDays(date: string, days: number): string {
  const { y, m, day } = parse(date);
  const t = new Date(Date.UTC(y, m - 1, day + days));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** The due date after `date` for this frequency. */
export function nextDueAfter(date: string, freq: BillFrequency, preferredDay?: number): string {
  switch (freq) {
    case "weekly": return addDays(date, 7);
    case "biweekly": return addDays(date, 14);
    case "monthly": return addMonths(date, 1, preferredDay);
    case "quarterly": return addMonths(date, 3, preferredDay);
    case "yearly": return addMonths(date, 12, preferredDay);
  }
}

/** Every due date of a bill from its next due date through `to` (inclusive). Capped for safety. */
export function dueDatesThrough(bill: Pick<Bill, "next_due" | "frequency">, to: string): string[] {
  const out: string[] = [];
  const day = parse(bill.next_due).day;
  let d = bill.next_due;
  while (d <= to && out.length < 60) {
    out.push(d);
    d = nextDueAfter(d, bill.frequency, day);
  }
  return out;
}

/** What a bill costs per month on average (a $120 yearly bill = $10/month to set aside). */
export function monthlyEquivalent(bill: Pick<Bill, "amount" | "frequency">): number {
  const perYear = FREQUENCIES.find((f) => f.key === bill.frequency)!.perYear;
  return fromCents(Math.round((toCents(bill.amount) * perYear) / 12));
}

export type DueItem = { bill: Bill; date: string; overdue: boolean };

/** Bills due between today and `to`, plus any overdue ones (due before today), soonest first. */
export function upcoming(bills: Bill[], today: string, to: string): DueItem[] {
  const items: DueItem[] = [];
  for (const b of bills) {
    for (const d of dueDatesThrough(b, to)) items.push({ bill: b, date: d, overdue: d < today });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.bill.name.localeCompare(b.bill.name));
}

export function monthEnd(today: string): string {
  const { y, m } = parse(today);
  return fmt(y, m, daysIn(y, m));
}

/** Total still due (in cents) per category from today to the end of the month, overdue included. */
export function dueThisMonthByCategory(bills: Bill[], today: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of upcoming(bills, today, monthEnd(today))) {
    out[item.bill.category] = (out[item.bill.category] ?? 0) + toCents(item.bill.amount);
  }
  return out;
}

export function billTotals(bills: Bill[]) {
  const monthlyC = bills.reduce((s, b) => s + toCents(monthlyEquivalent(b)), 0);
  const nonMonthly = bills.filter((b) => b.frequency === "quarterly" || b.frequency === "yearly");
  const setAsideC = nonMonthly.reduce((s, b) => s + toCents(monthlyEquivalent(b)), 0);
  return { monthly: fromCents(monthlyC), setAside: fromCents(setAsideC), count: bills.length };
}

/**
 * Commonly forgotten expenses: costs that don't show up every month, so they catch people
 * off guard. Amounts are typical US figures for a student or young adult, as editable starting points.
 */
export const FORGOTTEN: { name: string; category: string; amount: number; frequency: BillFrequency; why: string }[] = [
  { name: "Car registration and tabs", category: "Transportation", amount: 150, frequency: "yearly", why: "Due once a year, easy to forget until the reminder arrives." },
  { name: "Car maintenance (oil, tires)", category: "Transportation", amount: 360, frequency: "yearly", why: "Oil changes, wipers and tires add up to a few hundred a year." },
  { name: "Renter's insurance", category: "Insurance", amount: 150, frequency: "yearly", why: "Often required by landlords; usually $10–20 a month or paid yearly." },
  { name: "Car insurance", category: "Insurance", amount: 720, frequency: "quarterly", why: "Many plans bill every 6 or 3 months instead of monthly." },
  { name: "Amazon Prime", category: "Subscriptions", amount: 139, frequency: "yearly", why: "Renews automatically once a year." },
  { name: "Streaming services", category: "Subscriptions", amount: 16, frequency: "monthly", why: "Small charges that pile up across several services." },
  { name: "Phone upgrade or repair", category: "Shopping", amount: 300, frequency: "yearly", why: "Cracked screens and new phones are rarely budgeted." },
  { name: "Textbooks and course fees", category: "Education", amount: 250, frequency: "quarterly", why: "Every semester, and usually more than expected." },
  { name: "Parking permit", category: "Transportation", amount: 200, frequency: "yearly", why: "Campus and city permits are usually paid up front." },
  { name: "Gifts and holidays", category: "Gifts", amount: 400, frequency: "yearly", why: "Birthdays and the holidays come every year but feel like surprises." },
  { name: "Haircuts", category: "Personal care", amount: 30, frequency: "monthly", why: "Regular, small and easy to leave out." },
  { name: "Doctor and dental copays", category: "Health", amount: 200, frequency: "yearly", why: "Check-ups, prescriptions and copays." },
  { name: "Tax prep software", category: "Other", amount: 60, frequency: "yearly", why: "Every spring." },
  { name: "Pet vet visits", category: "Health", amount: 250, frequency: "yearly", why: "Vaccines and check-ups if you have a pet." },
];
