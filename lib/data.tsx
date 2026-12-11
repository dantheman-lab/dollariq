"use client";

/**
 * DataProvider loads all of the signed-in user's rows once and keeps them in
 * React state. Every create / update / delete goes to Supabase first and then
 * updates that state, so every page (dashboard, budgets, goals, evaluator…)
 * re-renders with the change immediately.
 *
 * Security is enforced by Row Level Security in the database, not here: the
 * queries below could not return another user's rows even if they tried.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getSupabase } from "./supabase";
import type { Account, Bill, Budget, Goal, GroceryItem, Profile, Transaction } from "./types";

type TableMap = {
  accounts: Account;
  transactions: Transaction;
  budgets: Budget;
  goals: Goal;
  grocery_items: GroceryItem;
  bills: Bill;
};
export type TableName = keyof TableMap;
type Row<T extends TableName> = TableMap[T];
type NewRow<T extends TableName> = Omit<Row<T>, "id" | "created_at">;

type State = { [K in TableName]: Row<K>[] } & { profile: Profile | null; billsMissing: boolean };

const ORDER: Record<TableName, { column: string; ascending: boolean }> = {
  accounts: { column: "created_at", ascending: true },
  transactions: { column: "date", ascending: false },
  budgets: { column: "category", ascending: true },
  goals: { column: "created_at", ascending: true },
  grocery_items: { column: "created_at", ascending: true },
  bills: { column: "next_due", ascending: true },
};

const NUMERIC: Partial<Record<TableName, string[]>> = {
  accounts: ["starting_balance"],
  transactions: ["amount"],
  budgets: ["monthly_limit"],
  goals: ["target_amount", "current_amount", "monthly_contribution"],
  grocery_items: ["unit_price", "quantity"],
  bills: ["amount"],
};

/** Postgres numeric can arrive as a string; normalize to numbers (keeping nulls). */
function normalize<T extends TableName>(table: T, row: Record<string, unknown>): Row<T> {
  const out = { ...row };
  for (const col of NUMERIC[table] ?? []) if (out[col] !== null && out[col] !== undefined) out[col] = Number(out[col]);
  return out as Row<T>;
}

function sortRows<T extends TableName>(table: T, rows: Row<T>[]): Row<T>[] {
  const { column, ascending } = ORDER[table];
  const dir = ascending ? 1 : -1;
  return [...rows].sort((a, b) => {
    const av = String((a as Record<string, unknown>)[column] ?? "");
    const bv = String((b as Record<string, unknown>)[column] ?? "");
    if (av !== bv) return av < bv ? -dir : dir;
    // newest created first as a tiebreaker for same-day transactions
    return String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
  });
}

type Ctx = State & {
  userId: string;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  create: <T extends TableName>(table: T, row: NewRow<T>) => Promise<Row<T>>;
  createMany: <T extends TableName>(table: T, rows: NewRow<T>[]) => Promise<Row<T>[]>;
  update: <T extends TableName>(table: T, id: string, patch: Partial<NewRow<T>>) => Promise<Row<T>>;
  remove: (table: TableName, id: string) => Promise<void>;
  removeAll: (table: TableName) => Promise<void>;
  saveProfile: (patch: Partial<Omit<Profile, "id">>) => Promise<Profile>;
};

const DataContext = createContext<Ctx | null>(null);

const EMPTY: State = { accounts: [], transactions: [], budgets: [], goals: [], grocery_items: [], bills: [], profile: null, billsMissing: false };
const TABLES: TableName[] = ["accounts", "transactions", "budgets", "goals", "grocery_items", "bills"];
// Tables added by a later migration: if one is missing, the app still works and that feature asks for the migration.
const OPTIONAL: TableName[] = ["bills"];
const isMissingTable = (msg: string) => /relation|does not exist|schema cache|Could not find the table/i.test(msg);

export function DataProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [state, setState] = useState<State>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const sb = getSupabase();
    try {
      const results = await Promise.all(
        TABLES.map((t) => sb.from(t).select("*").order(ORDER[t].column, { ascending: ORDER[t].ascending })),
      );
      const profileRes = await sb.from("profiles").select("*").eq("id", userId).maybeSingle();
      const billsMissing = results.some((r, i) => OPTIONAL.includes(TABLES[i]) && r.error && isMissingTable(r.error.message));
      const failed = [...results.filter((r, i) => !(OPTIONAL.includes(TABLES[i]) && billsMissing)), profileRes].find((r) => r.error);
      if (failed?.error) throw failed.error;

      let profile = profileRes.data as Profile | null;
      if (!profile) {
        const { data, error: e } = await sb.from("profiles").upsert({ id: userId }).select().single();
        if (e) throw e;
        profile = data as Profile;
      }
      const next = { ...EMPTY, billsMissing, profile: { ...profile, emergency_months_target: Number(profile.emergency_months_target ?? 3) } } as State;
      TABLES.forEach((t, i) => {
        (next[t] as unknown[]) = results[i].error ? [] : sortRows(t, (results[i].data ?? []).map((r) => normalize(t, r)));
      });
      setState(next);
      setError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message ?? String(e);
      setError(
        /relation|does not exist|schema cache/i.test(msg)
          ? "The database tables are missing. Run supabase/schema.sql in the Supabase SQL Editor."
          : msg,
      );
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    reload();
  }, [reload]);

  const value = useMemo<Ctx>(() => {
    const sb = getSupabase();
    const setTable = <T extends TableName>(table: T, fn: (rows: Row<T>[]) => Row<T>[]) =>
      setState((s) => ({ ...s, [table]: sortRows(table, fn(s[table] as Row<T>[])) }));

    return {
      ...state,
      userId,
      loading,
      error,
      reload,
      async create(table, row) {
        const { data, error: e } = await sb.from(table).insert(row as never).select().single();
        if (e) throw new Error(e.message);
        const saved = normalize(table, data);
        setTable(table, (rows) => [...rows, saved]);
        return saved;
      },
      async createMany(table, rows) {
        if (rows.length === 0) return [];
        const { data, error: e } = await sb.from(table).insert(rows as never).select();
        if (e) throw new Error(e.message);
        const saved = (data ?? []).map((r) => normalize(table, r));
        setTable(table, (existing) => [...existing, ...saved]);
        return saved;
      },
      async update(table, id, patch) {
        const { data, error: e } = await sb.from(table).update(patch as never).eq("id", id).select().single();
        if (e) throw new Error(e.message);
        const saved = normalize(table, data);
        setTable(table, (rows) => rows.map((r) => (r.id === id ? saved : r)));
        return saved;
      },
      async remove(table, id) {
        const { error: e } = await sb.from(table).delete().eq("id", id);
        if (e) throw new Error(e.message);
        setTable(table, (rows) => rows.filter((r) => r.id !== id));
        // Deleting an account un-links its transactions in the DB (on delete set null); mirror that.
        if (table === "accounts") {
          setState((s) => ({
            ...s,
            transactions: s.transactions.map((t) => ({
              ...t,
              account_id: t.account_id === id ? null : t.account_id,
              to_account_id: t.to_account_id === id ? null : t.to_account_id,
            })),
          }));
        }
      },
      async removeAll(table) {
        const { error: e } = await sb.from(table).delete().eq("user_id", userId);
        if (e) throw new Error(e.message);
        setTable(table, () => []);
      },
      async saveProfile(patch) {
        const { data, error: e } = await sb.from("profiles").upsert({ id: userId, ...patch, updated_at: new Date().toISOString() }).select().single();
        if (e) throw new Error(e.message);
        const p = { ...(data as Profile), emergency_months_target: Number((data as Profile).emergency_months_target) };
        setState((s) => ({ ...s, profile: p }));
        return p;
      },
    };
  }, [state, userId, loading, error, reload]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): Ctx {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useData must be used inside <DataProvider>");
  return ctx;
}
