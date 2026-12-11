export type AccountType = "checking" | "savings" | "cash" | "credit" | "investment";
export type TxnType = "income" | "expense" | "transfer";

export type Account = {
  id: string;
  name: string;
  type: AccountType;
  starting_balance: number;
  created_at?: string;
};

export type Transaction = {
  id: string;
  type: TxnType;
  amount: number;
  category: string;
  description: string;
  date: string; // YYYY-MM-DD
  account_id: string | null;
  to_account_id: string | null;
  created_at?: string;
};

export type Budget = {
  id: string;
  category: string;
  monthly_limit: number;
  created_at?: string;
};

export type Goal = {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date: string | null;
  monthly_contribution: number | null;
  created_at?: string;
};

export type BillFrequency = "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";

export type Bill = {
  id: string;
  name: string;
  amount: number;
  category: string;
  frequency: BillFrequency;
  next_due: string; // YYYY-MM-DD
  account_id: string | null;
  autopay: boolean;
  created_at?: string;
};

export type StoreKey = "kroger" | "walmart" | "safeway" | "winco";
export type StoreAlt = { price: number; name: string; url: string | null; unit?: string | null };
export type StorePrice = { price: number; name?: string | null; url?: string | null; unit?: string | null; at: string; manual?: boolean; alts?: StoreAlt[]; flag?: boolean /* likely not the same product: left out of totals */ };

export type GroceryItem = {
  id: string;
  name: string;
  quantity: number;
  unit_price: number | null;
  price_source: "manual" | StoreKey;
  store_prices?: Partial<Record<StoreKey, StorePrice>>;
  product_name: string | null;
  product_url: string | null;
  checked: boolean;
  created_at?: string;
};

export type Profile = {
  id: string;
  display_name: string | null;
  zip_code: string | null;
  emergency_months_target: number;
  grocery_trip_budget: number | null;
  kroger_location_id: string | null;
  kroger_location_name: string | null;
};

export const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "checking", label: "Checking" },
  { value: "savings", label: "Savings" },
  { value: "cash", label: "Cash" },
  { value: "credit", label: "Credit card" },
  { value: "investment", label: "Investment" },
];

export const EXPENSE_CATEGORIES = [
  "Housing",
  "Groceries",
  "Debt payments",
  "Insurance",
  "Dining",
  "Transportation",
  "Utilities",
  "Entertainment",
  "Shopping",
  "Health",
  "Education",
  "Subscriptions",
  "Personal care",
  "Travel",
  "Gifts",
  "Other",
];

export const INCOME_CATEGORIES = ["Paycheck", "Side income", "Financial aid", "Gift", "Refund", "Interest", "Other income"];

/**
 * Starter budget categories. `pct` is a typical share of take-home income, used to
 * suggest an amount when there's no spending history yet. `on` = ticked by default.
 */
export const STARTER_BUDGETS: { category: string; pct: number; on: boolean; note: string }[] = [
  { category: "Housing", pct: 0.3, on: true, note: "Rent or mortgage" },
  { category: "Groceries", pct: 0.1, on: true, note: "Food you cook at home" },
  { category: "Utilities", pct: 0.05, on: true, note: "Power, water, internet, phone" },
  { category: "Transportation", pct: 0.08, on: true, note: "Gas, transit, parking" },
  { category: "Debt payments", pct: 0.05, on: true, note: "Loans, minimum card payments" },
  { category: "Insurance", pct: 0.04, on: true, note: "Car, renters, health" },
  { category: "Dining", pct: 0.05, on: true, note: "Restaurants, coffee, takeout" },
  { category: "Subscriptions", pct: 0.01, on: false, note: "Streaming, apps, memberships" },
  { category: "Entertainment", pct: 0.03, on: false, note: "Movies, events, hobbies" },
  { category: "Shopping", pct: 0.04, on: false, note: "Clothes, household items" },
  { category: "Health", pct: 0.02, on: false, note: "Doctor, pharmacy, gym" },
  { category: "Personal care", pct: 0.02, on: false, note: "Haircuts, toiletries" },
  { category: "Education", pct: 0.02, on: false, note: "Books, supplies, fees" },
];
