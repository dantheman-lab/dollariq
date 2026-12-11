"use client";

import { useMemo, useState } from "react";
import { IconDownload, IconEdit, IconPlus, IconTrash } from "@/components/Icons";
import { downloadCSV } from "@/lib/csv";
import TransactionForm from "@/components/TransactionForm";
import { CatDot, ConfirmDelete, useToast } from "@/components/ui";
import { useData } from "@/lib/data";
import { monthKey, monthLabel, monthSummary, todayISO } from "@/lib/finance";
import { longDate, money } from "@/lib/format";
import type { Transaction } from "@/lib/types";

export default function TransactionsPage() {
  const { transactions, accounts, remove } = useData();
  const toast = useToast();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [month, setMonth] = useState(monthKey(todayISO()));
  const [type, setType] = useState<"all" | "income" | "expense" | "transfer">("all");
  const [category, setCategory] = useState("all");
  const [q, setQ] = useState("");

  const months = useMemo(() => {
    const set = new Set(transactions.map((t) => monthKey(t.date)));
    set.add(monthKey(todayISO()));
    return Array.from(set).sort().reverse();
  }, [transactions]);
  const categories = useMemo(() => Array.from(new Set(transactions.map((t) => t.category))).sort(), [transactions]);
  const acctName = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? "—";

  const rows = transactions.filter((t) =>
    (month === "all" || monthKey(t.date) === month) &&
    (type === "all" || t.type === type) &&
    (category === "all" || t.category === category) &&
    (!q || `${t.description} ${t.category}`.toLowerCase().includes(q.toLowerCase())),
  );
  const summary = month === "all" ? null : monthSummary(transactions, month);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Transactions</h1>
          <p>Every income, expense and transfer. Changes here update your balances, budgets and goals everywhere.</p>
        </div>
        <div className="page-actions">
          <button disabled={rows.length === 0} title="Download the transactions shown below as a spreadsheet (CSV)"
            onClick={() => downloadCSV(`dollariq-transactions-${month === "all" ? "all" : month}.csv`,
              ["Date", "Type", "Description", "Category", "Amount", "Account", "To account"],
              rows.map((t) => [t.date, t.type, t.description, t.category, t.amount, acctName(t.account_id), t.to_account_id ? acctName(t.to_account_id) : ""]))}>
            <IconDownload width={16} /> Download CSV
          </button>
          <button className="primary" data-tour="add-txn" onClick={() => setAdding(true)}><IconPlus width={16} /> Add transaction</button>
        </div>
      </div>

      {summary && (
        <div className="grid g-3" style={{ marginBottom: 18 }}>
          <div className="card stat"><div className="stat-label">Income · {monthLabel(month)}</div><div className="stat-value good-text">{money(summary.income)}</div></div>
          <div className="card stat"><div className="stat-label">Spending · {monthLabel(month)}</div><div className="stat-value">{money(summary.expenses)}</div></div>
          <div className="card stat"><div className="stat-label">Net</div><div className={`stat-value ${summary.net < 0 ? "bad-text" : ""}`}>{money(summary.net, { sign: true })}</div></div>
        </div>
      )}

      <div className="card">
        <div className="row wrap" style={{ gap: 10, marginBottom: 12 }}>
          <select value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: "auto" }} aria-label="Month">
            <option value="all">All months</option>
            {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <select value={type} onChange={(e) => setType(e.target.value as typeof type)} style={{ width: "auto" }} aria-label="Type">
            <option value="all">All types</option>
            <option value="expense">Expenses</option>
            <option value="income">Income</option>
            <option value="transfer">Transfers</option>
          </select>
          <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: "auto" }} aria-label="Category">
            <option value="all">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 240 }} aria-label="Search" />
          <span className="muted small" style={{ marginLeft: "auto" }}>{rows.length} shown</span>
        </div>

        {rows.length === 0 ? (
          <div className="empty">
            <h3>No transactions {transactions.length ? "match these filters" : "yet"}</h3>
            <p>{transactions.length ? "Try a different month or clear the search." : "Add your first income or expense to get started."}</p>
            {!transactions.length && <button className="primary" onClick={() => setAdding(true)}><IconPlus width={16} /> Add transaction</button>}
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Description</th><th>Category</th><th>Account</th><th className="amount">Amount</th><th /></tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td className="muted" style={{ whiteSpace: "nowrap" }}>{longDate(t.date)}</td>
                    <td>
                      <div className="row"><CatDot category={t.category} size={30} /><span>{t.description || <span className="muted">{t.category}</span>}</span></div>
                    </td>
                    <td>{t.type === "transfer" ? <span className="pill info">Transfer</span> : <span className="pill">{t.category}</span>}</td>
                    <td className="muted small">
                      {t.type === "transfer" ? `${acctName(t.account_id)} → ${acctName(t.to_account_id)}` : acctName(t.account_id)}
                    </td>
                    <td className={`amount ${t.type === "income" ? "good-text" : ""}`} style={{ fontWeight: 650 }}>
                      {t.type === "income" ? "+" : t.type === "expense" ? "−" : ""}{money(t.amount)}
                    </td>
                    <td className="actions">
                      <button className="icon-btn" aria-label="Edit" onClick={() => setEditing(t)}><IconEdit /></button>
                      <button className="icon-btn" aria-label="Delete" onClick={() => setDeleting(t)}><IconTrash /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {adding && <TransactionForm onClose={() => setAdding(false)} />}
      {editing && <TransactionForm existing={editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          what="transaction"
          detail={`${deleting.description || deleting.category} · ${money(deleting.amount)} on ${longDate(deleting.date)}. Balances and budgets will update.`}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try { await remove("transactions", deleting.id); toast("Transaction deleted"); setDeleting(null); }
            catch (e) { toast(e instanceof Error ? e.message : "Delete failed", "error"); }
          }}
        />
      )}
    </>
  );
}
