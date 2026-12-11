/**
 * Realistic sample data for a college student, relative to today's date:
 * five full months of history plus the current month so far, with a few one-off events.
 */
import { addMonths, addMonthsToDate, daysInMonth, monthKey, round2 } from "./finance";
import type { Account, Bill, Budget, Goal, GroceryItem, Transaction } from "./types";

type NewAccount = Omit<Account, "id" | "created_at">;
type NewTxn = Omit<Transaction, "id" | "created_at">;

export const SAMPLE_ACCOUNTS: NewAccount[] = [
  { name: "Everyday Checking", type: "checking", starting_balance: 520 },
  { name: "High-Yield Savings", type: "savings", starting_balance: 2800 },
  { name: "Student Visa", type: "credit", starting_balance: 310 },
  { name: "Cash", type: "cash", starting_balance: 60 },
];

export const SAMPLE_BUDGETS: Omit<Budget, "id">[] = [
  { category: "Housing", monthly_limit: 1050 },
  { category: "Groceries", monthly_limit: 340 },
  { category: "Dining", monthly_limit: 150 },
  { category: "Transportation", monthly_limit: 120 },
  { category: "Utilities", monthly_limit: 100 },
  { category: "Entertainment", monthly_limit: 80 },
  { category: "Shopping", monthly_limit: 100 },
  { category: "Subscriptions", monthly_limit: 30 },
];

export function sampleGoals(today: string): Omit<Goal, "id" | "created_at">[] {
  return [
    { name: "Emergency fund", target_amount: 6000, current_amount: 3200, target_date: addMonthsToDate(today, 12), monthly_contribution: 250 },
    { name: "Spring break trip", target_amount: 900, current_amount: 240, target_date: addMonthsToDate(today, 3), monthly_contribution: 150 },
    { name: "New laptop", target_amount: 1400, current_amount: 300, target_date: addMonthsToDate(today, 8), monthly_contribution: 140 },
  ];
}

export const SAMPLE_GROCERIES: Omit<GroceryItem, "id" | "created_at">[] = [
  { name: "Eggs, 1 dozen", quantity: 1, unit_price: 3.49, price_source: "manual", product_name: null, product_url: null, checked: false },
  { name: "Chicken breast, 2 lb", quantity: 1, unit_price: 8.99, price_source: "manual", product_name: null, product_url: null, checked: false },
  { name: "Rice, 5 lb", quantity: 1, unit_price: 5.29, price_source: "manual", product_name: null, product_url: null, checked: false },
  { name: "Bananas", quantity: 6, unit_price: 0.29, price_source: "manual", product_name: null, product_url: null, checked: false },
  { name: "Milk, 1 gallon", quantity: 1, unit_price: 3.79, price_source: "manual", product_name: null, product_url: null, checked: false },
  { name: "Coffee, 12 oz", quantity: 1, unit_price: 10.99, price_source: "manual", product_name: null, product_url: null, checked: false },
];

/** Deterministic pseudo-random numbers so the sample looks varied but is repeatable. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function sampleTransactions(today: string, ids: { checking: string; savings: string; credit: string; cash: string }): NewTxn[] {
  const rand = rng(325);
  const out: NewTxn[] = [];
  const current = monthKey(today);
  const between = (min: number, max: number) => round2(min + rand() * (max - min));

  let lastMonthCard = 310; // starting balance owed, then pay off the previous month's card charges, like a real statement
  for (let i = 5; i >= 0; i--) {
    const m = addMonths(current, -i);
    const dim = daysInMonth(m);
    const day = (d: number) => `${m}-${String(Math.min(d, dim)).padStart(2, "0")}`;
    let cardThisMonth = 0;
    const add = (t: Omit<NewTxn, "to_account_id"> & { to_account_id?: string | null }) => {
      if (t.type === "expense" && t.account_id === ids.credit) cardThisMonth += t.amount;
      if (t.date <= today) out.push({ to_account_id: null, ...t });
    };

    add({ type: "income", amount: 1180, category: "Paycheck", description: "Campus job paycheck", date: day(1), account_id: ids.checking });
    add({ type: "income", amount: 1180, category: "Paycheck", description: "Campus job paycheck", date: day(15), account_id: ids.checking });
    add({ type: "expense", amount: 1050, category: "Housing", description: "Rent", date: day(1), account_id: ids.checking });
    add({ type: "expense", amount: between(72, 96), category: "Utilities", description: "Power & internet", date: day(5), account_id: ids.checking });
    add({ type: "expense", amount: 11.99, category: "Subscriptions", description: "Spotify", date: day(8), account_id: ids.credit });
    add({ type: "expense", amount: 15.49, category: "Subscriptions", description: "Netflix", date: day(9), account_id: ids.credit });

    const stores = ["WinCo Foods", "Safeway", "Trader Joe's", "Walmart"];
    [3, 10, 17, 24].forEach((d, k) =>
      add({ type: "expense", amount: between(62, 98), category: "Groceries", description: stores[k], date: day(d), account_id: k % 2 ? ids.credit : ids.checking }),
    );
    const spots = ["Chipotle", "Coffee", "Pizza night", "Thai takeout", "Coffee", "Burgers"];
    [2, 6, 12, 16, 21, 27].forEach((d, k) =>
      add({ type: "expense", amount: between(6, 32), category: "Dining", description: spots[k], date: day(d), account_id: k === 1 || k === 4 ? ids.cash : ids.credit }),
    );
    [7, 22].forEach((d) => add({ type: "expense", amount: between(34, 52), category: "Transportation", description: "Gas", date: day(d), account_id: ids.credit }));
    add({ type: "expense", amount: between(18, 45), category: "Entertainment", description: "Movies with friends", date: day(13), account_id: ids.credit });
    add({ type: "expense", amount: between(25, 90), category: "Shopping", description: "Target run", date: day(19), account_id: ids.credit });
    add({ type: "transfer", amount: 200, category: "Transfer", description: "Monthly savings", date: day(16), account_id: ids.checking, to_account_id: ids.savings });
    if (lastMonthCard > 0)
      add({ type: "transfer", amount: round2(lastMonthCard), category: "Transfer", description: "Credit card payment", date: day(25), account_id: ids.checking, to_account_id: ids.credit });
    add({ type: "transfer", amount: 40, category: "Transfer", description: "ATM withdrawal", date: day(11), account_id: ids.checking, to_account_id: ids.cash });
    // One-off events that make the history look like real life.
    if (i === 5) add({ type: "expense", amount: 214.37, category: "Education", description: "Textbooks", date: day(4), account_id: ids.credit });
    if (i === 4) add({ type: "income", amount: 260, category: "Side income", description: "Tutoring", date: day(20), account_id: ids.checking });
    if (i === 3) add({ type: "expense", amount: 286.4, category: "Travel", description: "Flight home", date: day(9), account_id: ids.credit });
    if (i === 2) add({ type: "expense", amount: 48.5, category: "Health", description: "Pharmacy", date: day(18), account_id: ids.checking });
    if (i === 1) {
      add({ type: "income", amount: 180, category: "Side income", description: "Tutoring", date: day(22), account_id: ids.checking });
      add({ type: "expense", amount: 64.99, category: "Gifts", description: "Birthday gift", date: day(26), account_id: ids.credit });
    }
    lastMonthCard = cardThisMonth;
  }
  return out;
}

/** Recurring bills that match the sample transactions (rent on the 1st, utilities on the 5th…), plus two yearly costs. */
export function sampleBills(today: string, ids: { checking: string; credit: string }): Omit<Bill, "id" | "created_at">[] {
  const month = monthKey(today);
  // Next date on this day of the month that is after today.
  const nextOn = (d: number, monthsAhead = 0) => {
    let m = addMonths(month, monthsAhead);
    let date = `${m}-${String(Math.min(d, daysInMonth(m))).padStart(2, "0")}`;
    if (date <= today) { m = addMonths(m, 1); date = `${m}-${String(Math.min(d, daysInMonth(m))).padStart(2, "0")}`; }
    return date;
  };
  return [
    { name: "Rent", amount: 1050, category: "Housing", frequency: "monthly", next_due: nextOn(1), account_id: ids.checking, autopay: false },
    { name: "Power & internet", amount: 85, category: "Utilities", frequency: "monthly", next_due: nextOn(5), account_id: ids.checking, autopay: true },
    { name: "Spotify", amount: 11.99, category: "Subscriptions", frequency: "monthly", next_due: nextOn(8), account_id: ids.credit, autopay: true },
    { name: "Netflix", amount: 15.49, category: "Subscriptions", frequency: "monthly", next_due: nextOn(9), account_id: ids.credit, autopay: true },
    { name: "Renter's insurance", amount: 150, category: "Insurance", frequency: "yearly", next_due: nextOn(15, 2), account_id: ids.checking, autopay: false },
    { name: "Car registration and tabs", amount: 150, category: "Transportation", frequency: "yearly", next_due: nextOn(20, 4), account_id: ids.checking, autopay: false },
  ];
}
