"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Modal, useToast } from "@/components/ui";
import { useSampleData } from "@/components/useSampleData";
import { IconDownload } from "@/components/Icons";
import { monthlyEquivalent } from "@/lib/bills";
import { downloadCSV } from "@/lib/csv";
import { useData, type TableName } from "@/lib/data";
import { accountBalances, todayISO } from "@/lib/finance";
import { getSupabase } from "@/lib/supabase";

export default function SettingsPage() {
  const data = useData();
  const { profile, saveProfile, removeAll } = data;
  const toast = useToast();
  const { load, busy: loading } = useSampleData();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [months, setMonths] = useState(String(profile?.emergency_months_target ?? 3));
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [status, setStatus] = useState<{ products: boolean; walmart?: boolean; groceries: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/prices/status").then((r) => r.json()).then(setStatus).catch(() => setStatus(null));
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    const m = Number(months);
    if (!Number.isFinite(m) || m < 0 || m > 24) return toast("Emergency target must be between 0 and 24 months.", "error");
    setSaving(true);
    try {
      await saveProfile({ display_name: name.trim().slice(0, 40) || null, emergency_months_target: Math.round(m * 10) / 10 });
      toast("Settings saved");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSaving(false);
    }
  }

  const counts = {
    accounts: data.accounts.length,
    transactions: data.transactions.length,
    budgets: data.budgets.length,
    goals: data.goals.length,
    grocery_items: data.grocery_items.length,
    bills: data.bills.length,
  };
  const hasData = Object.values(counts).some((n) => n > 0);

  const name_ = (id: string | null) => data.accounts.find((a) => a.id === id)?.name ?? "";
  const balances = accountBalances(data.accounts, data.transactions);
  const exports = [
    { label: "Transactions", file: "transactions", headers: ["Date", "Type", "Description", "Category", "Amount", "Account", "To account"],
      rows: data.transactions.map((t) => [t.date, t.type, t.description, t.category, t.amount, name_(t.account_id), name_(t.to_account_id)]) },
    { label: "Accounts", file: "accounts", headers: ["Account", "Type", "Starting balance", "Current balance"],
      rows: data.accounts.map((a) => [a.name, a.type, a.starting_balance, balances[a.id] ?? a.starting_balance]) },
    { label: "Budgets", file: "budgets", headers: ["Category", "Monthly limit"], rows: data.budgets.map((b) => [b.category, b.monthly_limit]) },
    { label: "Bills", file: "bills", headers: ["Bill", "Amount", "How often", "Per month", "Category", "Next due", "Paid from", "Autopay"],
      rows: data.bills.map((b) => [b.name, b.amount, b.frequency, monthlyEquivalent(b), b.category, b.next_due, name_(b.account_id), b.autopay ? "yes" : "no"]) },
    { label: "Goals", file: "goals", headers: ["Goal", "Target", "Saved", "Target date", "Monthly contribution"],
      rows: data.goals.map((g) => [g.name, g.target_amount, g.current_amount, g.target_date ?? "", g.monthly_contribution ?? ""]) },
  ];

  return (
    <>
      <div className="page-head"><div><h1>Settings</h1><p>Your profile, planning preferences, and data.</p></div></div>
      <div className="grid g-2" style={{ alignItems: "start" }} data-tour="settings">
        <form className="card stack" onSubmit={save} style={{ gap: 14 }}>
          <h2>Profile & planning</h2>
          <label className="field">First name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
          <label className="field">Emergency fund target (months of expenses)
            <input type="number" min={0} max={24} step={0.5} value={months} onChange={(e) => setMonths(e.target.value)} />
            <span className="hint">Used by Can I Buy This? to judge whether your cash cushion is healthy. 3–6 months is a common guideline.</span>
          </label>
          <button className="primary" type="submit" disabled={saving} style={{ alignSelf: "flex-start" }}>{saving ? "Saving…" : "Save"}</button>
        </form>

        <div className="stack">
          <div className="card">
            <h2>Your data</h2>
            <p className="small muted mt-8">
              {counts.accounts} accounts · {counts.transactions} transactions · {counts.budgets} budgets · {counts.goals} goals · {counts.bills} bills · {counts.grocery_items} grocery items
            </p>
            <div className="row wrap mt-16">
              <button disabled={loading} onClick={async () => { try { await load(); toast("Sample data added"); } catch (e) { toast(e instanceof Error ? e.message : "Failed", "error"); } }}>
                {loading ? "Adding…" : "Add sample data"}
              </button>
              <button className="danger" disabled={!hasData} onClick={() => setConfirmClear(true)}>Delete all my data</button>
            </div>
            <p className="hint mt-8">Sample data adds four accounts, six months of transactions, budgets, bills and goals so you can explore every feature.</p>
          </div>
          <div className="card">
            <h2>Download your data</h2>
            <p className="small muted mt-8">Spreadsheet files (CSV) that open in Excel, Numbers or Google Sheets.</p>
            <div className="row wrap mt-12" style={{ gap: 8 }}>
              {exports.map((x) => (
                <button key={x.label} className="sm" disabled={x.rows.length === 0} onClick={() => downloadCSV(`dollariq-${x.file}-${todayISO()}.csv`, x.headers, x.rows)}>
                  <IconDownload width={14} /> {x.label}
                </button>
              ))}
            </div>
          </div>
          <div className="card">
            <h2>Live price sources</h2>
            <div className="list mt-8 small">
              <div className="list-row"><span style={{ flex: 1 }}>Product comparison (SerpApi · Google Shopping)</span><span className={`pill ${status?.products ? "good" : "warn"}`}>{status ? (status.products ? "Connected" : "Not configured") : "…"}</span></div>
              <div className="list-row"><span style={{ flex: 1 }}>Walmart grocery prices (SerpApi · Walmart)</span><span className={`pill ${status?.walmart ? "good" : "warn"}`}>{status ? (status.walmart ? "Connected" : "Not configured") : "…"}</span></div>
              <div className="list-row"><span style={{ flex: 1 }}>Grocery prices (Kroger Public API)</span><span className={`pill ${status?.groceries ? "good" : "warn"}`}>{status ? (status.groceries ? "Connected" : "Not configured") : "…"}</span></div>
            </div>
            <p className="hint mt-8">These are set by the app&apos;s server environment variables, not per user. Without them, Smart Shopping uses retailer links and your own price entries — never made-up prices. Safeway and WinCo have no public price data, so their prices are always ones you enter.</p>
          </div>
          <ChangePassword />
          <div className="card">
            <h2>Privacy</h2>
            <p className="small muted mt-8">Your financial data is stored in Supabase with row-level security: only your signed-in account can read or change it. DollarIQ doesn&apos;t connect to your bank — everything is entered by you.</p>
          </div>
        </div>
      </div>

      {confirmClear && <ClearData counts={counts} onClose={() => setConfirmClear(false)} onConfirm={async () => {
        // Order matters: transactions reference accounts.
        const order: TableName[] = ["transactions", ...(data.billsMissing ? [] : ["bills" as const]), "accounts", "budgets", "goals", "grocery_items"];
        for (const t of order) await removeAll(t);
        toast("All data deleted");
      }} />}
    </>
  );
}

function ClearData({ counts, onClose, onConfirm }: { counts: Record<string, number>; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <Modal title="Delete all your data?" onClose={onClose}
      footer={<>
        <button onClick={onClose}>Cancel</button>
        <button className="danger-solid" disabled={text !== "DELETE" || busy} onClick={async () => {
          setBusy(true);
          try { await onConfirm(); onClose(); } catch (e) { toast(e instanceof Error ? e.message : "Delete failed", "error"); } finally { setBusy(false); }
        }}>{busy ? "Deleting…" : "Delete everything"}</button>
      </>}>
      <p>This permanently deletes {counts.transactions} transactions, {counts.accounts} accounts, {counts.budgets} budgets, {counts.goals} goals and {counts.grocery_items} grocery items. Your login stays. This can&apos;t be undone.</p>
      <label className="field mt-16">Type DELETE to confirm<input value={text} onChange={(e) => setText(e.target.value)} /></label>
    </Modal>
  );
}

function ChangePassword() {
  const toast = useToast();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setError("Use at least 8 characters.");
    if (pw !== confirm) return setError("The two passwords don't match.");
    setBusy(true); setError(null);
    const { error: err } = await getSupabase().auth.updateUser({ password: pw });
    setBusy(false);
    if (err) return setError(err.message);
    setPw(""); setConfirm("");
    toast("Password changed");
  }

  return (
    <div className="card">
      <h2>Change password</h2>
      <form onSubmit={submit} className="stack mt-12" style={{ gap: 12 }}>
        <label className="field">New password
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
        </label>
        <label className="field">Confirm new password
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </label>
        {error && <div className="form-error">{error}</div>}
        <div><button type="submit" disabled={busy || !pw}>{busy ? "Saving…" : "Change password"}</button></div>
      </form>
    </div>
  );
}
