"use client";

import { useMemo, useState, type FormEvent } from "react";
import { IconChevronLeft, IconChevronRight, IconEdit, IconPlus, IconTrash } from "@/components/Icons";
import { CatDot, ConfirmDelete, Modal, MoneyInput, Progress, useToast } from "@/components/ui";
import { useData } from "@/lib/data";
import {
  addMonths, budgetStatuses, budgetTotals, daysInMonth, monthKey, monthLabel, monthSummary, monthlyHistory, todayISO,
  type BudgetStatus,
} from "@/lib/finance";
import { money, parseAmount, pct } from "@/lib/format";
import { useFinance } from "@/lib/useFinance";
import { EXPENSE_CATEGORIES, STARTER_BUDGETS, type Budget } from "@/lib/types";

export default function BudgetsPage() {
  const { budgets, transactions, remove } = useData();
  const toast = useToast();
  const today = todayISO();
  const current = monthKey(today);
  const [month, setMonth] = useState(current);
  const [editing, setEditing] = useState<Budget | "new" | null>(null);
  const [deleting, setDeleting] = useState<Budget | null>(null);
  const [starter, setStarter] = useState(false);

  const statuses = useMemo(() => budgetStatuses(budgets, transactions, month), [budgets, transactions, month]);
  const summary = useMemo(() => monthSummary(transactions, month), [transactions, month]);
  const totals = budgetTotals(statuses, summary);
  const budgeted = new Set(budgets.map((b) => b.category));
  const unbudgeted = summary.byCategory.filter((c) => !budgeted.has(c.category));
  const isCurrent = month === current;
  const daysLeft = isCurrent ? daysInMonth(month) - Number(today.slice(8, 10)) + 1 : 0;
  const elapsed = isCurrent ? (Number(today.slice(8, 10)) - 0.5) / daysInMonth(month) : month < current ? 1 : 0;

  // Average spending over the last 3 months per category, to suggest budget amounts.
  const history = useMemo(() => monthlyHistory(transactions, addMonths(current, -1), 3), [transactions, current]);
  const avgFor = (cat: string) => {
    const vals = history.map((h) => h.byCategory.find((c) => c.category === cat)?.amount ?? 0);
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  };

  const over = statuses.filter((s) => s.status === "over");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Budgets</h1>
          <p>Monthly spending limits by category. Each budget repeats every month.</p>
        </div>
        <div className="page-actions">
          <div className="row" style={{ gap: 4 }}>
            <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month"><IconChevronLeft /></button>
            <strong style={{ minWidth: 130, textAlign: "center" }}>{monthLabel(month)}</strong>
            <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} disabled={month >= current} aria-label="Next month"><IconChevronRight /></button>
          </div>
          <button onClick={() => setStarter(true)}>Starter budgets</button>
          <button className="primary" onClick={() => setEditing("new")}><IconPlus width={16} /> New budget</button>
        </div>
      </div>

      <div className="grid g-4" style={{ marginBottom: 18 }} data-tour="budgets">
        <div className="card stat hero">
          <div className="stat-label">Left to spend</div>
          <div className="stat-value">{money(totals.remaining)}</div>
          <div className="stat-sub">{isCurrent && daysLeft > 0 ? `${money(totals.remaining / daysLeft)}/day for ${daysLeft} days` : "across all budgets"}</div>
        </div>
        <div className="card stat"><div className="stat-label">Budgeted</div><div className="stat-value">{money(totals.limit)}</div><div className="stat-sub">{statuses.length} categories</div></div>
        <div className="card stat"><div className="stat-label">Spent in budgets</div><div className="stat-value">{money(totals.spent)}</div><div className="stat-sub">{totals.limit > 0 ? pct(totals.spent / totals.limit) : "—"} of budgeted</div></div>
        <div className="card stat"><div className="stat-label">Over budget</div><div className={`stat-value ${over.length ? "bad-text" : "good-text"}`}>{over.length}</div><div className="stat-sub">{over.length ? over.map((o) => o.category).join(", ") : "Nothing over — nice"}</div></div>
      </div>

      <div className="grid g-main">
        <div className="card">
          <div className="card-head"><h2>Category budgets</h2>{isCurrent && <span className="tiny muted">Line marks how far through the month you are</span>}</div>
          {statuses.length === 0 ? (
            <div className="empty">
              <h3>No budgets yet</h3>
              <p>Start with the basics — housing, groceries, utilities, transportation, debt payments — then add or remove whatever fits your life.</p>
              <div className="row" style={{ justifyContent: "center" }}>
                <button className="primary" onClick={() => setStarter(true)}>Start with the basics</button>
                <button onClick={() => setEditing("new")}><IconPlus width={16} /> One at a time</button>
              </div>
            </div>
          ) : (
            <div className="list">
              {statuses.map((s) => (
                <BudgetRow key={s.id} s={s} elapsed={elapsed} onEdit={() => setEditing(budgets.find((b) => b.id === s.id)!)}
                  onDelete={() => setDeleting(budgets.find((b) => b.id === s.id)!)} />
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <div className="card">
            <h2>Spending without a budget</h2>
            <p className="muted small mt-8">Categories you spent in this month that have no budget.</p>
            {unbudgeted.length === 0 ? (
              <p className="small mt-12 good-text">All of this month&apos;s spending is budgeted.</p>
            ) : (
              <div className="list mt-8">
                {unbudgeted.map((c) => (
                  <div className="list-row" key={c.category}>
                    <CatDot category={c.category} size={30} />
                    <span style={{ flex: 1 }}>{c.category}</span>
                    <strong className="num">{money(c.amount)}</strong>
                    <button className="sm" onClick={() => setEditing({ id: "", category: c.category, monthly_limit: Math.ceil(Math.max(avgFor(c.category), c.amount) / 10) * 10 })}>Budget it</button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="card">
            <h2>How budgets work here</h2>
            <ul className="small muted" style={{ paddingLeft: 18, margin: "10px 0 0", display: "grid", gap: 6 }}>
              <li><b>On track</b> under 80% used, <b>close</b> at 80–100%, <b>over</b> past the limit.</li>
              <li>Only expenses count — transfers (like credit card payments) don&apos;t.</li>
              <li>&ldquo;Left to spend&rdquo; doesn&apos;t let overspending in one category cancel out another.</li>
              <li>Remaining budget is treated as already planned on the <b>Can I Buy This?</b> page.</li>
            </ul>
          </div>
        </div>
      </div>

      {starter && <StarterBudgets avgFor={avgFor} onClose={() => setStarter(false)} />}
      {editing && <BudgetForm existing={editing === "new" ? undefined : editing} suggest={avgFor} onClose={() => setEditing(null)} />}
      {deleting && (
        <ConfirmDelete what={`the ${deleting.category} budget`} detail="Your transactions stay; only the limit is removed."
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try { await remove("budgets", deleting.id); toast("Budget deleted"); setDeleting(null); }
            catch (e) { toast(e instanceof Error ? e.message : "Delete failed", "error"); }
          }} />
      )}
    </>
  );
}

function BudgetRow({ s, elapsed, onEdit, onDelete }: { s: BudgetStatus; elapsed: number; onEdit: () => void; onDelete: () => void }) {
  const label = s.status === "over" ? "Over" : s.status === "warning" ? "Close" : "On track";
  return (
    <div className="list-row" style={{ alignItems: "flex-start" }}>
      <CatDot category={s.category} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row between">
          <div className="row"><strong>{s.category}</strong><span className={`pill ${s.status === "over" ? "bad" : s.status === "warning" ? "warn" : "good"}`}>{label}</span></div>
          <div className="num small"><strong>{money(s.spent)}</strong> <span className="muted">of {money(s.limit)}</span></div>
        </div>
        <div className="mt-8"><Progress value={s.pct} status={s.status} marker={elapsed} /></div>
        <div className="row between mt-8 small">
          <span className={s.remaining < 0 ? "bad-text" : "muted"}>
            {s.remaining < 0 ? `${money(-s.remaining)} over budget` : `${money(s.remaining)} left`}
          </span>
          <span className="muted">{pct(s.pct)} used</span>
        </div>
      </div>
      <div className="row" style={{ gap: 0 }}>
        <button className="icon-btn" aria-label={`Edit ${s.category} budget`} onClick={onEdit}><IconEdit /></button>
        <button className="icon-btn" aria-label={`Delete ${s.category} budget`} onClick={onDelete}><IconTrash /></button>
      </div>
    </div>
  );
}

function BudgetForm({ existing, onClose, suggest }: { existing?: Budget; onClose: () => void; suggest: (c: string) => number }) {
  const { budgets, transactions, create, update } = useData();
  const toast = useToast();
  const isEdit = Boolean(existing?.id);
  const [category, setCategory] = useState(existing?.category ?? "");
  const [custom, setCustom] = useState("");
  const [limit, setLimit] = useState(existing ? String(existing.monthly_limit) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const used = new Set(budgets.filter((b) => b.id !== existing?.id).map((b) => b.category));
  const options = Array.from(new Set([...EXPENSE_CATEGORIES, ...transactions.filter((t) => t.type === "expense").map((t) => t.category), ...(existing ? [existing.category] : [])]))
    .filter((c) => !used.has(c));
  const cat = category === "__new" ? custom.trim() : category;
  const avg = cat ? suggest(cat) : 0;
  // Suggested: categories you already spend in without a budget first, then common basics.
  const spentIn = Array.from(new Set(transactions.filter((t) => t.type === "expense").map((t) => t.category)));
  const suggestions = Array.from(new Set([...spentIn, ...STARTER_BUDGETS.map((b) => b.category)]))
    .filter((c) => !used.has(c)).slice(0, 8);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const amt = parseAmount(limit);
    if (!cat) return setError("Choose a category.");
    if (used.has(cat)) return setError(`You already have a ${cat} budget.`);
    if (!Number.isFinite(amt) || amt <= 0) return setError("Enter a monthly limit greater than $0.");
    setBusy(true);
    try {
      if (isEdit) await update("budgets", existing!.id, { category: cat, monthly_limit: amt });
      else await create("budgets", { category: cat, monthly_limit: amt });
      toast(isEdit ? "Budget updated" : "Budget created");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={isEdit ? "Edit budget" : "New budget"} onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" type="submit" form="budget-form" disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <form id="budget-form" onSubmit={submit} className="form-grid">
        {!isEdit && suggestions.length > 0 && (
          <div className="full">
            <div className="tiny muted" style={{ fontWeight: 600, marginBottom: 6 }}>Suggested</div>
            <div className="row wrap" style={{ gap: 6 }}>
              {suggestions.map((c) => (
                <button type="button" key={c} className={`sm ${category === c ? "primary" : ""}`}
                  onClick={() => { setCategory(c); const a = suggest(c); if (a > 0 && !limit) setLimit(String(Math.ceil(a / 5) * 5)); }}>
                  {c}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="field full">Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="" disabled>Choose…</option>
            {options.map((c) => <option key={c} value={c}>{c}</option>)}
            <option value="__new">+ New category…</option>
          </select>
          {category === "__new" && <input placeholder="Category name" value={custom} maxLength={40} onChange={(e) => setCustom(e.target.value)} autoFocus />}
        </label>
        <label className="field full">Monthly limit
          <MoneyInput value={limit} onChange={setLimit} />
          {avg > 0 && (
            <span className="hint">
              You&apos;ve averaged {money(avg)}/month on {cat} over the last 3 months.{" "}
              <a href="#" onClick={(e) => { e.preventDefault(); setLimit(String(Math.ceil(avg / 5) * 5)); }}>Use {money(Math.ceil(avg / 5) * 5, { cents: false })}</a>
            </span>
          )}
        </label>
        {error && <div className="form-error full">{error}</div>}
      </form>
    </Modal>
  );
}

/** Pick from a base set of budget categories, adjust amounts, add your own, then create them all at once. */
function StarterBudgets({ onClose, avgFor }: { onClose: () => void; avgFor: (c: string) => number }) {
  const { budgets, createMany } = useData();
  const { average } = useFinance();
  const toast = useToast();
  const existing = new Set(budgets.map((b) => b.category));
  const suggestFor = (c: string, pct: number) => {
    const avg = avgFor(c);
    if (avg > 0) return { amount: String(Math.ceil(avg / 5) * 5), why: `you average ${money(avg, { cents: false })}/mo` };
    if (average.income > 0) return { amount: String(Math.round((average.income * pct) / 5) * 5), why: `~${Math.round(pct * 100)}% of income` };
    return { amount: "", why: "" };
  };
  type Row = { category: string; note: string; on: boolean; amount: string; why: string; custom?: boolean };
  const [rows, setRows] = useState<Row[]>(() =>
    STARTER_BUDGETS.filter((b) => !existing.has(b.category)).map((b) => ({ category: b.category, note: b.note, on: b.on, ...suggestFor(b.category, b.pct) })),
  );
  const [newCat, setNewCat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const chosen = rows.filter((r) => r.on);
  const total = chosen.reduce((sum, r) => sum + (Number.isFinite(parseAmount(r.amount)) ? parseAmount(r.amount) : 0), 0);

  function addCustom() {
    const c = newCat.trim().slice(0, 40);
    if (!c) return;
    if (existing.has(c) || rows.some((r) => r.category.toLowerCase() === c.toLowerCase())) return setError(`${c} is already on the list.`);
    setRows([...rows, { category: c, note: "Your category", on: true, ...suggestFor(c, 0), custom: true }]);
    setNewCat("");
    setError(null);
  }

  async function save() {
    setError(null);
    if (chosen.length === 0) return setError("Tick at least one category.");
    const bad = chosen.find((r) => !(parseAmount(r.amount) > 0));
    if (bad) return setError(`Enter a monthly amount for ${bad.category}.`);
    setBusy(true);
    try {
      await createMany("budgets", chosen.map((r) => ({ category: r.category, monthly_limit: parseAmount(r.amount) })));
      toast(`Created ${chosen.length} budgets`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't create budgets");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Start with the basics" onClose={onClose} wide
      footer={<>
        <span className="small muted" style={{ marginRight: "auto" }}>
          {chosen.length} budgets · {money(total, { cents: false })}/mo
          {average.income > 0 && ` · ${Math.round((total / average.income) * 100)}% of typical income`}
        </span>
        <button onClick={onClose}>Cancel</button>
        <button className="primary" onClick={save} disabled={busy}>{busy ? "Creating…" : `Create ${chosen.length} budgets`}</button>
      </>}>
      <p className="small muted">Tick the categories you want, adjust the amounts, and add anything that's missing. Suggested amounts come from your spending history{average.income > 0 ? " or a typical share of your income" : ""}.</p>
      {rows.length === 0 && <p className="mt-12">You already have budgets for all the basics. Add your own below.</p>}
      <div className="list mt-8">
        {rows.map((r, i) => (
          <div key={r.category} className="list-row" style={{ opacity: r.on ? 1 : 0.55 }}>
            <input type="checkbox" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} aria-label={`Include ${r.category}`} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>{r.category}</strong>
              <div className="tiny muted">{r.note}{r.why && ` · suggested: ${r.why}`}</div>
            </div>
            <div style={{ width: 130 }}><MoneyInput value={r.amount} onChange={(v) => set(i, { amount: v, on: true })} placeholder="Amount" /></div>
            {r.custom && <button className="icon-btn" aria-label={`Remove ${r.category}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><IconTrash /></button>}
          </div>
        ))}
      </div>
      <div className="row mt-12" style={{ gap: 8 }}>
        <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Add your own category, e.g. Pet care" maxLength={40}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }} />
        <button className="sm" onClick={addCustom}><IconPlus width={14} /> Add</button>
      </div>
      {existing.size > 0 && <p className="hint mt-8">Already budgeted: {Array.from(existing).join(", ")}.</p>}
      {error && <div className="form-error mt-12">{error}</div>}
    </Modal>
  );
}
