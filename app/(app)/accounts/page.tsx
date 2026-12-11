"use client";

import { useState, type FormEvent } from "react";
import { IconEdit, IconPlus, IconTrash } from "@/components/Icons";
import { ConfirmDelete, Modal, MoneyInput, useToast } from "@/components/ui";
import { useData } from "@/lib/data";
import { isLiability } from "@/lib/finance";
import { money, parseAmount } from "@/lib/format";
import { useFinance } from "@/lib/useFinance";
import { ACCOUNT_TYPES, type Account, type AccountType } from "@/lib/types";

export default function AccountsPage() {
  const { accounts, transactions, remove } = useData();
  const { balances, totals } = useFinance();
  const toast = useToast();
  const [editing, setEditing] = useState<Account | "new" | null>(null);
  const [deleting, setDeleting] = useState<Account | null>(null);

  const linkedCount = (id: string) => transactions.filter((t) => t.account_id === id || t.to_account_id === id).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Accounts</h1>
          <p>Balances are calculated from each account&apos;s starting balance plus every transaction linked to it.</p>
        </div>
        <button className="primary" onClick={() => setEditing("new")}><IconPlus width={16} /> Add account</button>
      </div>

      <div className="grid g-3" style={{ marginBottom: 18 }} data-tour="accounts">
        <div className="card stat hero"><div className="stat-label">Net worth</div><div className="stat-value">{money(totals.netWorth)}</div><div className="stat-sub">Assets minus credit card balances</div></div>
        <div className="card stat"><div className="stat-label">Assets</div><div className="stat-value">{money(totals.assets)}</div><div className="stat-sub">{money(totals.liquid)} available as cash</div></div>
        <div className="card stat"><div className="stat-label">Credit card balances</div><div className="stat-value">{money(totals.liabilities)}</div><div className="stat-sub">Amount owed</div></div>
      </div>

      <div className="card">
        {accounts.length === 0 ? (
          <div className="empty">
            <h3>No accounts yet</h3>
            <p>Add your checking, savings and credit cards with today&apos;s balance.</p>
            <button className="primary" onClick={() => setEditing("new")}><IconPlus width={16} /> Add account</button>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Account</th><th>Type</th><th className="amount">Starting balance</th><th className="amount">Current balance</th><th /></tr></thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td style={{ fontWeight: 650 }}>{a.name}<div className="tiny muted" style={{ fontWeight: 450 }}>{linkedCount(a.id)} transactions</div></td>
                    <td><span className={`pill ${isLiability(a) ? "warn" : "brand"}`}>{ACCOUNT_TYPES.find((t) => t.value === a.type)?.label}</span></td>
                    <td className="amount muted">{money(a.starting_balance)}</td>
                    <td className="amount" style={{ fontWeight: 700, fontSize: 16 }}>
                      {money(balances[a.id] ?? 0)}
                      {isLiability(a) && <div className="tiny muted" style={{ fontWeight: 450 }}>owed</div>}
                    </td>
                    <td className="actions">
                      <button className="icon-btn" aria-label="Edit" onClick={() => setEditing(a)}><IconEdit /></button>
                      <button className="icon-btn" aria-label="Delete" onClick={() => setDeleting(a)}><IconTrash /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && <AccountForm existing={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete
          what={`"${deleting.name}"`}
          detail={`Its ${linkedCount(deleting.id)} transactions will be kept but no longer linked to an account. This can't be undone.`}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try { await remove("accounts", deleting.id); toast("Account deleted"); setDeleting(null); }
            catch (e) { toast(e instanceof Error ? e.message : "Delete failed", "error"); }
          }}
        />
      )}
    </>
  );
}

function AccountForm({ existing, onClose }: { existing?: Account; onClose: () => void }) {
  const { create, update, transactions } = useData();
  const { balances } = useFinance();
  const toast = useToast();
  const [name, setName] = useState(existing?.name ?? "");
  const [type, setType] = useState<AccountType>(existing?.type ?? "checking");
  // New accounts ask for today's balance; edits show the starting balance.
  const [balance, setBalance] = useState(existing ? existing.starting_balance.toFixed(2) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hasTxns = existing ? transactions.some((t) => t.account_id === existing.id || t.to_account_id === existing.id) : false;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const amt = balance.trim() === "" ? 0 : parseAmount(balance);
    if (!name.trim()) return setError("Give the account a name.");
    if (!Number.isFinite(amt)) return setError("Enter a valid balance.");
    setBusy(true);
    try {
      const row = { name: name.trim().slice(0, 60), type, starting_balance: amt };
      if (existing) await update("accounts", existing.id, row);
      else await create("accounts", row);
      toast(existing ? "Account updated" : "Account added");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={existing ? "Edit account" : "Add account"} onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" type="submit" form="acct-form" disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <form id="acct-form" onSubmit={submit} className="form-grid">
        <label className="field full">Name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. BECU Checking" autoFocus /></label>
        <label className="field">Type
          <select value={type} onChange={(e) => setType(e.target.value as AccountType)}>
            {ACCOUNT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        <label className="field">{type === "credit" ? "Amount owed" : "Balance"}{existing ? " (starting)" : " today"}
          <MoneyInput value={balance} onChange={setBalance} />
        </label>
        <p className="hint full">
          {existing && hasTxns
            ? `This is the balance before any linked transactions. Current balance: ${money(balances[existing.id] ?? 0)}.`
            : type === "credit"
              ? "Enter what you currently owe on the card (0 if paid off)."
              : "Transactions you add to this account will adjust the balance from here."}
        </p>
        {error && <div className="form-error full">{error}</div>}
      </form>
    </Modal>
  );
}
