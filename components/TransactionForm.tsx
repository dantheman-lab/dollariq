"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useData } from "@/lib/data";
import { todayISO } from "@/lib/finance";
import { parseAmount } from "@/lib/format";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, type Transaction, type TxnType } from "@/lib/types";
import { Modal, MoneyInput, useToast } from "./ui";

export default function TransactionForm({ existing, onClose, defaults, onSaved }: {
  existing?: Transaction;
  onClose: () => void;
  defaults?: Partial<Transaction>;
  onSaved?: (t: Transaction) => void;
}) {
  const { accounts, budgets, transactions, create, update } = useData();
  const toast = useToast();
  const init = existing ?? defaults;
  const [type, setType] = useState<TxnType>(init?.type ?? "expense");
  const [amount, setAmount] = useState(existing ? existing.amount.toFixed(2) : init?.amount ? String(init.amount) : "");
  const [category, setCategory] = useState(init?.category ?? "");
  const [customCat, setCustomCat] = useState("");
  const [description, setDescription] = useState(init?.description ?? "");
  const [date, setDate] = useState(init?.date ?? todayISO());
  const [accountId, setAccountId] = useState(init?.account_id ?? accounts.find((a) => a.type === "checking")?.id ?? accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(init?.to_account_id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Category choices: presets + any the user already uses (budgets or past transactions).
  const categories = useMemo(() => {
    if (type === "transfer") return [];
    const preset = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const used = transactions.filter((t) => t.type === type).map((t) => t.category);
    const fromBudgets = type === "expense" ? budgets.map((b) => b.category) : [];
    return Array.from(new Set([...preset, ...fromBudgets, ...used]));
  }, [type, transactions, budgets]);

  const effectiveCategory = type === "transfer" ? "Transfer" : category === "__new" ? customCat.trim() : category;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const amt = parseAmount(amount);
    if (!Number.isFinite(amt) || amt <= 0) return setError("Enter an amount greater than $0.");
    if (amt > 9_999_999) return setError("That amount is too large.");
    if (!effectiveCategory) return setError("Choose a category.");
    if (!date) return setError("Choose a date.");
    if (type === "transfer") {
      if (!accountId || !toAccountId) return setError("Choose both accounts for a transfer.");
      if (accountId === toAccountId) return setError("Pick two different accounts.");
    }
    const row = {
      type,
      amount: amt,
      category: effectiveCategory,
      description: description.trim().slice(0, 120),
      date,
      account_id: accountId || null,
      to_account_id: type === "transfer" ? toAccountId : null,
    };
    setBusy(true);
    try {
      const saved = existing ? await update("transactions", existing.id, row) : await create("transactions", row);
      toast(existing ? "Transaction updated" : "Transaction added");
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={existing ? "Edit transaction" : "Add transaction"}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" type="submit" form="txn-form" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </>
      }
    >
      <form id="txn-form" onSubmit={submit} className="stack" style={{ gap: 14 }}>
        <div className="seg" role="tablist" aria-label="Transaction type">
          {(["expense", "income", "transfer"] as TxnType[]).map((t) => (
            <button type="button" key={t} className={type === t ? "on" : ""} onClick={() => { setType(t); setCategory(""); }}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        <div className="form-grid">
          <label className="field">Amount
            <MoneyInput value={amount} onChange={setAmount} autoFocus={!existing} required />
          </label>
          <label className="field">Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          {type !== "transfer" && (
            <label className="field full">Category
              <select value={category} onChange={(e) => setCategory(e.target.value)} required>
                <option value="" disabled>Choose a category…</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value="__new">+ New category…</option>
              </select>
              {category === "__new" && (
                <input placeholder="Category name" value={customCat} maxLength={40} onChange={(e) => setCustomCat(e.target.value)} autoFocus />
              )}
            </label>
          )}
          <label className="field full">Description
            <input value={description} maxLength={120} onChange={(e) => setDescription(e.target.value)}
              placeholder={type === "income" ? "e.g. Paycheck" : type === "transfer" ? "e.g. Credit card payment" : "e.g. Trader Joe's"} />
          </label>
          <label className={`field ${type === "transfer" ? "" : "full"}`}>
            {type === "transfer" ? "From account" : type === "income" ? "Deposited to" : "Paid from"}
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {type !== "transfer" && <option value="">No account</option>}
              {type === "transfer" && <option value="" disabled>Choose…</option>}
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          {type === "transfer" && (
            <label className="field">To account
              <select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                <option value="" disabled>Choose…</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
        </div>
        {type === "transfer" && (
          <p className="hint">Transfers move money between your accounts (like paying a credit card or saving). They don&apos;t count as income or spending.</p>
        )}
        {accounts.length === 0 && <p className="hint">Tip: add an account on the Accounts page so balances update automatically.</p>}
        {error && <div className="form-error">{error}</div>}
      </form>
    </Modal>
  );
}
