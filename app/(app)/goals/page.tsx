"use client";

import { useMemo, useState, type FormEvent } from "react";
import { GoalLines } from "@/components/Charts";
import { IconEdit, IconPlus, IconTrash } from "@/components/Icons";
import { Callout, ConfirmDelete, Modal, MoneyInput, Progress, useToast } from "@/components/ui";
import { useData } from "@/lib/data";
import { addMonths, monthLabel, monthlyHistory, projectGoal, round2, toCents, fromCents, type GoalProjection } from "@/lib/finance";
import { durationMonths, longDate, money, parseAmount } from "@/lib/format";
import { useFinance } from "@/lib/useFinance";
import type { Goal } from "@/lib/types";

const STATUS: Record<GoalProjection["status"], { label: string; cls: string }> = {
  complete: { label: "Reached", cls: "good" },
  "on-track": { label: "On track", cls: "good" },
  behind: { label: "Behind", cls: "warn" },
  "no-plan": { label: "No monthly plan", cls: "" },
  "past-due": { label: "Past target date", cls: "bad" },
};

export default function GoalsPage() {
  const { goals, remove } = useData();
  const f = useFinance();
  const toast = useToast();
  const [editing, setEditing] = useState<Goal | "new" | null>(null);
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const [adding, setAdding] = useState<Goal | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const projections = goals.map((g) => ({ g, p: projectGoal(g, f.today) }));
  const active = projections.filter(({ p }) => !p.complete);
  const planned = fromCents(active.reduce((s, { p }) => s + toCents(p.contribution), 0));
  const needed = fromCents(active.reduce((s, { p }) => s + toCents(p.requiredMonthly ?? 0), 0));
  const selected = projections.find(({ g }) => g.id === selectedId) ?? active[0] ?? projections[0];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Goals</h1>
          <p>Set a target and a date. DollarIQ projects when you&apos;ll get there and shows what would get you there faster.</p>
        </div>
        <button className="primary" onClick={() => setEditing("new")}><IconPlus width={16} /> New goal</button>
      </div>

      {goals.length > 0 && (
        <div className="grid g-3" style={{ marginBottom: 18 }}>
          <div className="card stat hero">
            <div className="stat-label">You typically save</div>
            <div className="stat-value">{f.average.basis === "none" ? "—" : `${money(f.average.net, { cents: false })}/mo`}</div>
            <div className="stat-sub">{f.average.basis === "complete" ? `Income − spending, last ${f.average.monthsUsed} month(s)` : "Based on limited data so far"}</div>
          </div>
          <div className="card stat">
            <div className="stat-label">Planned for goals</div>
            <div className="stat-value">{money(planned, { cents: false })}/mo</div>
            <div className="stat-sub">across {active.length} active goal{active.length === 1 ? "" : "s"}</div>
          </div>
          <div className="card stat">
            <div className="stat-label">Needed to hit every date</div>
            <div className={`stat-value ${needed > planned ? "warn-text" : ""}`}>{money(needed, { cents: false })}/mo</div>
            <div className="stat-sub">{needed > planned ? `Your plan is ${money(needed - planned, { cents: false })}/mo short` : "Your plan covers your dates"}</div>
          </div>
        </div>
      )}

      {goals.length > 0 && f.average.basis !== "none" && planned > Math.max(0, f.average.net) && (
        <div style={{ marginBottom: 18 }}>
          <Callout kind="caution" title="Your goal plan is bigger than what you usually save">
            You plan to put {money(planned, { cents: false })}/month toward goals, but on average you have {money(Math.max(0, f.average.net), { cents: false })}/month left after spending.
            Trimming a category below (try the what-if tool) or adjusting goal dates would close the {money(planned - Math.max(0, f.average.net), { cents: false })} gap.
          </Callout>
        </div>
      )}

      {goals.length === 0 ? (
        <div className="card empty">
          <h3>No goals yet</h3>
          <p>Emergency fund, a trip, paying off a card, a down payment — give it a target and a date.</p>
          <button className="primary" onClick={() => setEditing("new")}><IconPlus width={16} /> Create your first goal</button>
        </div>
      ) : (
        <div className="grid g-main">
          <div className="stack">
            {projections.map(({ g, p }) => (
              <div key={g.id} className="card" onClick={() => setSelectedId(g.id)}
                style={{ cursor: "pointer", outline: selected?.g.id === g.id ? "2px solid var(--brand-2)" : undefined }}>
                <div className="row between" style={{ alignItems: "flex-start" }}>
                  <div>
                    <div className="row"><h2>{g.name}</h2><span className={`pill ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span></div>
                    <div className="small muted mt-8">
                      {g.target_date ? `Target ${longDate(g.target_date)}` : "No target date"}
                      {p.contribution > 0 && ` · saving ${money(p.contribution, { cents: false })}/mo`}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 0 }} onClick={(e) => e.stopPropagation()}>
                    <button className="sm" onClick={() => setAdding(g)} disabled={p.complete}>+ Add money</button>
                    <button className="icon-btn" aria-label="Edit goal" onClick={() => setEditing(g)}><IconEdit /></button>
                    <button className="icon-btn" aria-label="Delete goal" onClick={() => setDeleting(g)}><IconTrash /></button>
                  </div>
                </div>
                <div className="row between mt-16">
                  <span className="num"><strong style={{ fontSize: 20 }}>{money(p.saved)}</strong> <span className="muted">of {money(g.target_amount)}</span></span>
                  <strong>{Math.round(p.pct * 100)}%</strong>
                </div>
                <div className="mt-8"><Progress value={p.pct} thick /></div>
                {!p.complete && (
                  <div className="grid g-3 mt-16 small">
                    <div><div className="muted tiny">Still needed</div><strong>{money(p.remaining)}</strong></div>
                    <div><div className="muted tiny">To hit target date</div><strong>{p.requiredMonthly === null ? "—" : p.status === "past-due" ? "Date passed" : `${money(p.requiredMonthly)}/mo`}</strong></div>
                    <div><div className="muted tiny">Projected finish</div><strong>{p.projectedDate ? longDate(p.projectedDate) : "Set a monthly amount"}</strong></div>
                  </div>
                )}
              </div>
            ))}
          </div>
          {selected && <WhatIf goal={selected.g} p={selected.p} />}
        </div>
      )}

      {editing && <GoalForm existing={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      {adding && <AddMoney goal={adding} onClose={() => setAdding(null)} />}
      {deleting && (
        <ConfirmDelete what={`"${deleting.name}"`} onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try { await remove("goals", deleting.id); toast("Goal deleted"); setDeleting(null); }
            catch (e) { toast(e instanceof Error ? e.message : "Delete failed", "error"); }
          }} />
      )}
    </>
  );
}

/** What-if simulator: redirect a cut in one spending category (or extra savings) to this goal. */
function WhatIf({ goal, p }: { goal: Goal; p: GoalProjection }) {
  const { transactions } = useData();
  const f = useFinance();
  const hist = useMemo(() => monthlyHistory(transactions, addMonths(f.month, -1), 3), [transactions, f.month]);
  const cats = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const h of hist) for (const c of h.byCategory) totals[c.category] = (totals[c.category] ?? 0) + c.amount / hist.length;
    return Object.entries(totals).map(([category, avg]) => ({ category, avg: round2(avg) })).sort((a, b) => b.avg - a.avg);
  }, [hist]);
  const [cat, setCat] = useState("");
  const [cut, setCut] = useState(0);
  const catAvg = cats.find((c) => c.category === cat)?.avg ?? 0;
  const max = cat ? Math.max(5, Math.ceil(catAvg)) : 500;
  const extra = Math.min(cut, max);

  const after = projectGoal(goal, f.today, extra);
  const monthsSaved = p.monthsToGoal !== null && after.monthsToGoal !== null ? p.monthsToGoal - after.monthsToGoal : null;

  // Chart: saved balance by month for current plan vs. what-if.
  const horizon = Math.min(120, Math.ceil(Math.max(p.monthsToGoal ?? 24, after.monthsToGoal ?? 0, p.monthsLeft ?? 0, 6)) + 1);
  const data = Array.from({ length: horizon + 1 }, (_, m) => {
    const base = Math.min(goal.target_amount, goal.current_amount + p.contribution * m);
    const alt = Math.min(goal.target_amount, goal.current_amount + (p.contribution + extra) * m);
    return { label: monthLabel(addMonths(f.month, m), "short"), plan: round2(base), whatIf: round2(alt) };
  });

  if (p.complete) {
    return <div className="card"><h2>{goal.name}</h2><Callout kind="good" title="Goal reached!">You&apos;ve saved the full {money(goal.target_amount)}.</Callout></div>;
  }

  return (
    <div className="card" style={{ alignSelf: "start", position: "sticky", top: 20 }} data-tour="whatif">
      <h2>What if…? <span className="muted" style={{ fontWeight: 500 }}>· {goal.name}</span></h2>
      <p className="small muted mt-8">See how spending less in one category, and saving the difference, changes when you reach this goal.</p>
      <div className="form-grid mt-16">
        <label className="field full">Spend less on
          <select value={cat} onChange={(e) => { setCat(e.target.value); setCut(0); }}>
            <option value="">Any category (just save more)</option>
            {cats.map((c) => <option key={c.category} value={c.category}>{c.category} — avg {money(c.avg, { cents: false })}/mo</option>)}
          </select>
        </label>
        <label className="field full">
          <span className="row between"><span>Monthly amount</span><strong className="num" style={{ color: "var(--ink)" }}>{money(extra, { cents: false })}/mo</strong></span>
          <input type="range" min={0} max={max} step={5} value={extra} onChange={(e) => setCut(Number(e.target.value))} />
          {cat && <span className="hint">That&apos;s {catAvg > 0 ? Math.round((extra / catAvg) * 100) : 0}% of what you usually spend on {cat}.</span>}
        </label>
      </div>
      <div className="grid g-2 mt-12">
        <div className="card" style={{ padding: 14, background: "var(--surface-2)", boxShadow: "none" }}>
          <div className="tiny muted">Current plan</div>
          <strong>{p.projectedDate ? longDate(p.projectedDate) : "Never (no monthly amount)"}</strong>
          <div className="tiny muted">{p.monthsToGoal !== null ? durationMonths(p.monthsToGoal) : ""}</div>
        </div>
        <div className="card" style={{ padding: 14, background: "var(--brand-soft)", boxShadow: "none", borderColor: "#cfe9df" }}>
          <div className="tiny muted">With this change</div>
          <strong>{after.projectedDate ? longDate(after.projectedDate) : "—"}</strong>
          <div className="tiny" style={{ color: "var(--brand)" }}>
            {extra > 0 && monthsSaved !== null ? `${durationMonths(monthsSaved)} sooner` : extra > 0 && p.monthsToGoal === null ? `${durationMonths(after.monthsToGoal ?? 0)} from now` : "Move the slider"}
          </div>
        </div>
      </div>
      {goal.target_date && extra > 0 && (
        <p className="small mt-12">
          {after.status === "on-track"
            ? <span className="good-text">✓ You&apos;d hit your {longDate(goal.target_date)} target.</span>
            : <span className="warn-text">Still after your {longDate(goal.target_date)} target — you&apos;d need {money(after.requiredMonthly ?? 0)}/mo in total.</span>}
        </p>
      )}
      <div className="mt-16">
        <GoalLines data={data} target={goal.target_amount}
          series={[{ key: "plan", name: "Current plan", color: "#173a5c" }, { key: "whatIf", name: "What-if", color: "#12a581", dashed: true }]} />
      </div>
    </div>
  );
}

function GoalForm({ existing, onClose }: { existing?: Goal; onClose: () => void }) {
  const { create, update } = useData();
  const { today } = useFinance();
  const toast = useToast();
  const [name, setName] = useState(existing?.name ?? "");
  const [target, setTarget] = useState(existing ? String(existing.target_amount) : "");
  const [current, setCurrent] = useState(existing ? String(existing.current_amount) : "");
  const [date, setDate] = useState(existing?.target_date ?? "");
  const [monthly, setMonthly] = useState(existing?.monthly_contribution != null ? String(existing.monthly_contribution) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const t = parseAmount(target);
  const c = current.trim() === "" ? 0 : parseAmount(current);
  const preview = Number.isFinite(t) && t > 0 && Number.isFinite(c)
    ? projectGoal({ id: "", name, target_amount: t, current_amount: c, target_date: date || null, monthly_contribution: monthly ? parseAmount(monthly) : null }, today)
    : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const m = monthly.trim() === "" ? null : parseAmount(monthly);
    if (!name.trim()) return setError("Name your goal.");
    if (!Number.isFinite(t) || t <= 0) return setError("Enter a target amount greater than $0.");
    if (!Number.isFinite(c) || c < 0) return setError("Amount saved can't be negative.");
    if (m !== null && (!Number.isFinite(m) || m < 0)) return setError("Enter a valid monthly amount.");
    if (date && date <= today && !existing) return setError("Pick a target date in the future.");
    setBusy(true);
    try {
      const row = { name: name.trim().slice(0, 60), target_amount: t, current_amount: c, target_date: date || null, monthly_contribution: m };
      if (existing) await update("goals", existing.id, row);
      else await create("goals", row);
      toast(existing ? "Goal updated" : "Goal created");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={existing ? "Edit goal" : "New goal"} onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" type="submit" form="goal-form" disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <form id="goal-form" onSubmit={submit} className="form-grid">
        <label className="field full">Goal name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Emergency fund" autoFocus /></label>
        <label className="field">Target amount<MoneyInput value={target} onChange={setTarget} /></label>
        <label className="field">Already saved<MoneyInput value={current} onChange={setCurrent} /></label>
        <label className="field">Target date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field">I can save per month<MoneyInput value={monthly} onChange={setMonthly} /></label>
        {preview && !preview.complete && (
          <div className="full small" style={{ background: "var(--surface-2)", borderRadius: 10, padding: "10px 12px" }}>
            {preview.requiredMonthly !== null && preview.status !== "past-due" && <>To reach it by the target date you need <b>{money(preview.requiredMonthly)}/month</b>. </>}
            {preview.projectedDate ? <>At your monthly amount you&apos;d finish around <b>{longDate(preview.projectedDate)}</b>.</> : <>Add a monthly amount to see a projected finish date.</>}
            {preview.requiredMonthly !== null && preview.status !== "past-due" && !monthly && (
              <> <a href="#" onClick={(e) => { e.preventDefault(); setMonthly(String(Math.ceil(preview.requiredMonthly!))); }}>Use {money(Math.ceil(preview.requiredMonthly), { cents: false })}</a></>
            )}
          </div>
        )}
        {error && <div className="form-error full">{error}</div>}
      </form>
    </Modal>
  );
}

function AddMoney({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const { update } = useData();
  const toast = useToast();
  const [amount, setAmount] = useState(goal.monthly_contribution ? String(goal.monthly_contribution) : "");
  const [mode, setMode] = useState<"add" | "withdraw">("add");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = parseAmount(amount);
    if (!Number.isFinite(a) || a <= 0) return setError("Enter an amount greater than $0.");
    const next = fromCents(toCents(goal.current_amount) + (mode === "add" ? 1 : -1) * toCents(a));
    if (next < 0) return setError(`You can withdraw at most ${money(goal.current_amount)}.`);
    setBusy(true);
    try {
      await update("goals", goal.id, { current_amount: next });
      toast(next >= goal.target_amount ? `🎉 ${goal.name} reached!` : `${goal.name}: ${money(next)} saved`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={`Update "${goal.name}"`} onClose={onClose}
      footer={<><button onClick={onClose}>Cancel</button><button className="primary" type="submit" form="add-form" disabled={busy}>Save</button></>}>
      <form id="add-form" onSubmit={submit} className="stack" style={{ gap: 14 }}>
        <div className="seg">
          <button type="button" className={mode === "add" ? "on" : ""} onClick={() => setMode("add")}>Add money</button>
          <button type="button" className={mode === "withdraw" ? "on" : ""} onClick={() => setMode("withdraw")}>Withdraw</button>
        </div>
        <label className="field">Amount<MoneyInput value={amount} onChange={setAmount} autoFocus /></label>
        <p className="hint">Currently saved: {money(goal.current_amount)} of {money(goal.target_amount)}. Goal savings are tracked separately from account balances — if you moved money into a savings account, you can also log it as a transfer.</p>
        {error && <div className="form-error">{error}</div>}
      </form>
    </Modal>
  );
}
