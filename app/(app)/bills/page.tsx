"use client";

import { useMemo, useState, type FormEvent } from "react";
import { IconCalendar, IconCheck, IconEdit, IconPlus, IconTrash } from "@/components/Icons";
import { Callout, CatDot, ConfirmDelete, Modal, MoneyInput, useToast } from "@/components/ui";
import { addDays, billTotals, FORGOTTEN, FREQUENCIES, monthEnd, monthlyEquivalent, nextDueAfter, upcoming } from "@/lib/bills";
import { useData } from "@/lib/data";
import { isLiability, todayISO } from "@/lib/finance";
import { money, parseAmount, shortDate } from "@/lib/format";
import { sampleBills } from "@/lib/sampleData";
import { EXPENSE_CATEGORIES, type Bill, type BillFrequency } from "@/lib/types";

type Draft = Partial<Bill> & { name: string };

export default function BillsPage() {
  const { bills, billsMissing, accounts, create, createMany, update, remove } = useData();
  const toast = useToast();
  const today = todayISO();
  const [editing, setEditing] = useState<Draft | Bill | null>(null);
  const [deleting, setDeleting] = useState<Bill | null>(null);
  const [paying, setPaying] = useState<string | null>(null);

  const totals = billTotals(bills);
  const soon = useMemo(() => upcoming(bills, today, addDays(today, 45)), [bills, today]);
  const dueThisMonth = soon.filter((i) => i.date <= monthEnd(today)).reduce((s, i) => s + i.bill.amount, 0);
  const overdue = soon.filter((i) => i.overdue);
  const have = new Set(bills.map((b) => b.name.toLowerCase()));
  const forgotten = FORGOTTEN.filter((f) => !have.has(f.name.toLowerCase()));

  /** Record the payment as an expense and move the bill to its next due date. */
  async function markPaid(b: Bill) {
    setPaying(b.id);
    try {
      const account = accounts.find((a) => a.id === b.account_id) ?? accounts.find((a) => !isLiability(a)) ?? null;
      await create("transactions", {
        type: "expense", amount: b.amount, category: b.category, description: b.name,
        date: today, account_id: account?.id ?? null, to_account_id: null,
      });
      const next = nextDueAfter(b.next_due, b.frequency, Number(b.next_due.slice(8, 10)));
      await update("bills", b.id, { next_due: next });
      toast(`${b.name} paid · next due ${shortDate(next)}`);
    } catch (e) { toast(e instanceof Error ? e.message : "Couldn't record the payment", "error"); }
    finally { setPaying(null); }
  }

  if (billsMissing) {
    return (
      <>
        <div className="page-head"><div><h1>Bills</h1><p>Recurring bills and the costs that sneak up on you.</p></div></div>
        <Callout kind="info" title="One-time database update needed">
          Bills need a new table. In Supabase, open <b>SQL Editor → New query</b>, paste the contents of <code>supabase/migrations/003_recurring_bills.sql</code>, and click <b>Run</b>. Then reload this page.
        </Callout>
      </>
    );
  }

  const firstOf = new Set<string>(); // only the next occurrence of each bill can be marked paid

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Bills</h1>
          <p>Recurring bills and the costs that sneak up on you. They count toward &ldquo;Can I Buy This?&rdquo; so a purchase never eats your rent.</p>
        </div>
        <div className="page-actions">
          <button className="primary" onClick={() => setEditing({ name: "" })}><IconPlus width={16} /> Add bill</button>
        </div>
      </div>

      <div className="grid g-4" style={{ marginBottom: 18 }}>
        <div className="card stat"><div className="stat-label">Bills per month</div><div className="stat-value">{money(totals.monthly)}</div><div className="small muted">{totals.count} bill{totals.count === 1 ? "" : "s"}, averaged to a month</div></div>
        <div className="card stat"><div className="stat-label">Still due this month</div><div className="stat-value">{money(dueThisMonth)}</div><div className="small muted">through {shortDate(monthEnd(today))}</div></div>
        <div className="card stat"><div className="stat-label">Set aside monthly</div><div className="stat-value">{money(totals.setAside)}</div><div className="small muted">for yearly and quarterly bills</div></div>
        <div className="card stat"><div className="stat-label">Next bill</div><div className="stat-value" style={{ fontSize: 20 }}>{soon[0] ? soon[0].bill.name : "—"}</div><div className="small muted">{soon[0] ? `${money(soon[0].bill.amount)} · ${soon[0].overdue ? "overdue" : shortDate(soon[0].date)}` : "No bills yet"}</div></div>
      </div>

      {overdue.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <Callout kind="caution" title={`${overdue.length} bill${overdue.length === 1 ? " is" : "s are"} past due`}>
            {overdue.map((o) => `${o.bill.name} (${shortDate(o.date)})`).join(", ")}. If you&apos;ve paid, mark it paid so your balances and plan stay accurate.
          </Callout>
        </div>
      )}

      <div className="grid g-main">
        <div className="stack">
          <div className="card">
            <div className="card-head"><h2>Coming up</h2><span className="small muted">next 45 days</span></div>
            {soon.length === 0 ? (
              <div className="empty">
                <h3>Add your first bill</h3>
                <p>Add rent, your phone plan and subscriptions, or start with the commonly forgotten expenses.</p>
                {accounts.length > 0 && (
                  <button className="sm mt-12" onClick={async () => {
                    const checking = accounts.find((a) => a.type === "checking") ?? accounts.find((a) => !isLiability(a)) ?? accounts[0];
                    const credit = accounts.find((a) => a.type === "credit") ?? checking;
                    try { await createMany("bills", sampleBills(today, { checking: checking.id, credit: credit.id })); toast("Example bills added. Edit them to match yours"); }
                    catch (e) { toast(e instanceof Error ? e.message : "Couldn't add bills", "error"); }
                  }}>Add example bills</button>
                )}
              </div>
            ) : (
              <div className="list">
                {soon.map((i) => {
                  const canPay = !firstOf.has(i.bill.id);
                  firstOf.add(i.bill.id);
                  return (
                    <div key={`${i.bill.id}-${i.date}`} className="list-row">
                      <div className="bill-date" aria-hidden="true">
                        <span>{new Date(`${i.date}T00:00:00`).toLocaleString("en-US", { month: "short" })}</span>
                        <strong>{Number(i.date.slice(8, 10))}</strong>
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{i.bill.name}</div>
                        <div className="tiny muted row wrap" style={{ gap: 6 }}>
                          <span className="row" style={{ gap: 4 }}><CatDot category={i.bill.category} />{i.bill.category}</span>
                          <span>· {FREQUENCIES.find((f) => f.key === i.bill.frequency)?.label}</span>
                          {i.bill.autopay && <span className="pill info">Autopay</span>}
                          {i.overdue && <span className="pill bad">Overdue</span>}
                        </div>
                      </div>
                      <strong className="num">{money(i.bill.amount)}</strong>
                      {canPay ? (
                        <button className="sm" onClick={() => markPaid(i.bill)} disabled={paying === i.bill.id}>
                          <IconCheck width={14} /> {paying === i.bill.id ? "Saving…" : "Mark paid"}
                        </button>
                      ) : <span style={{ width: 96 }} />}
                    </div>
                  );
                })}
              </div>
            )}
            <p className="tiny muted mt-12">Mark paid records the payment as an expense (from the bill&apos;s account) and moves the bill to its next due date.</p>
          </div>

          {bills.length > 0 && (
            <div className="card">
              <div className="card-head"><h2>All bills</h2></div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Bill</th><th>How often</th><th className="amount">Amount</th><th className="amount">Per month</th><th>Next due</th><th /></tr></thead>
                  <tbody>
                    {bills.map((b) => (
                      <tr key={b.id}>
                        <td><div style={{ fontWeight: 600 }}>{b.name}</div><div className="tiny muted">{b.category}{b.account_id ? ` · ${accounts.find((a) => a.id === b.account_id)?.name ?? ""}` : ""}</div></td>
                        <td>{FREQUENCIES.find((f) => f.key === b.frequency)?.label}</td>
                        <td className="amount">{money(b.amount)}</td>
                        <td className="amount muted">{money(monthlyEquivalent(b))}</td>
                        <td>{shortDate(b.next_due)}</td>
                        <td className="actions">
                          <button className="icon-btn" aria-label={`Edit ${b.name}`} onClick={() => setEditing(b)}><IconEdit /></button>
                          <button className="icon-btn" aria-label={`Delete ${b.name}`} onClick={() => setDeleting(b)}><IconTrash /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="stack">
          <div className="card" data-tour="forgotten">
            <div className="card-head"><h2>Commonly forgotten expenses</h2></div>
            <p className="small muted">Costs that don&apos;t come every month, so they catch people off guard. Add the ones that apply to you; yearly costs become a small monthly set-aside.</p>
            {forgotten.length === 0 ? <p className="small mt-12">You&apos;ve added all of them. Nice planning.</p> : (
              <div className="list mt-8">
                {forgotten.map((f) => (
                  <div key={f.name} className="list-row" style={{ alignItems: "flex-start" }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }} className="small">{f.name}</div>
                      <div className="tiny muted">{f.why}</div>
                      <div className="tiny mt-4">
                        ~{money(f.amount, { cents: false })} {FREQUENCIES.find((x) => x.key === f.frequency)?.label.toLowerCase()}
                        {f.frequency !== "monthly" && <> · <span className="good-text">{money(monthlyEquivalent(f))}/mo to set aside</span></>}
                      </div>
                    </div>
                    <button className="sm" onClick={() => setEditing({ name: f.name, amount: f.amount, category: f.category, frequency: f.frequency })}>
                      <IconPlus width={14} /> Add
                    </button>
                  </div>
                ))}
              </div>
            )}
            <p className="tiny muted mt-12">Amounts are typical starting points. Change them to match your own costs when you add one.</p>
          </div>
        </div>
      </div>

      {editing && <BillForm draft={editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete what={deleting.name} detail="Past payments stay in your transactions." onCancel={() => setDeleting(null)}
          onConfirm={async () => { await remove("bills", deleting.id); toast("Bill deleted"); setDeleting(null); }} />
      )}
    </>
  );
}

function BillForm({ draft, onClose }: { draft: Draft | Bill; onClose: () => void }) {
  const { accounts, create, update } = useData();
  const toast = useToast();
  const isEdit = "id" in draft && Boolean(draft.id);
  const today = todayISO();
  const firstOfNext = `${nextDueAfter(`${today.slice(0, 8)}01`, "monthly")}`;
  const [name, setName] = useState(draft.name ?? "");
  const [amount, setAmount] = useState(draft.amount != null ? String(draft.amount) : "");
  const [category, setCategory] = useState(draft.category ?? "Housing");
  const [frequency, setFrequency] = useState<BillFrequency>(draft.frequency ?? "monthly");
  const [nextDue, setNextDue] = useState(draft.next_due ?? firstOfNext);
  const [accountId, setAccountId] = useState(draft.account_id ?? "");
  const [autopay, setAutopay] = useState(draft.autopay ?? false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const amt = parseAmount(amount);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Enter a name for the bill.");
    if (!Number.isFinite(amt) || amt <= 0) return setError("Enter an amount greater than $0.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDue)) return setError("Choose the next due date.");
    setBusy(true);
    const row = { name: name.trim().slice(0, 60), amount: amt, category, frequency, next_due: nextDue, account_id: accountId || null, autopay };
    try {
      if (isEdit) await update("bills", (draft as Bill).id, row);
      else await create("bills", row);
      toast(isEdit ? "Bill updated" : `${row.name} added`);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(/bills|schema cache/.test(msg) ? "Run supabase/migrations/003_recurring_bills.sql in Supabase first." : msg);
    } finally { setBusy(false); }
  }

  return (
    <Modal title={isEdit ? "Edit bill" : "Add bill"} onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" type="submit" form="bill-form" disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <form id="bill-form" onSubmit={submit} className="form-grid">
        <label className="field full">Name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Rent, phone plan, Spotify…" maxLength={60} autoFocus={!draft.name} />
        </label>
        <label className="field">Amount
          <MoneyInput value={amount} onChange={setAmount} />
        </label>
        <label className="field">How often
          <select value={frequency} onChange={(e) => setFrequency(e.target.value as BillFrequency)}>
            {FREQUENCIES.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </label>
        <label className="field">Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {Array.from(new Set([...EXPENSE_CATEGORIES, category])).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="field">Next due date
          <input type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} />
        </label>
        <label className="field">Paid from (optional)
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Not set</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className="field row" style={{ gap: 8, alignSelf: "end", flexDirection: "row", alignItems: "center" }}>
          <input type="checkbox" checked={autopay} onChange={(e) => setAutopay(e.target.checked)} /> Autopay is on
        </label>
        {Number.isFinite(amt) && amt > 0 && frequency !== "monthly" && (
          <p className="hint full">That&apos;s about <b>{money(monthlyEquivalent({ amount: amt, frequency }))}</b> a month to set aside.</p>
        )}
        {error && <div className="form-error full">{error}</div>}
      </form>
    </Modal>
  );
}
