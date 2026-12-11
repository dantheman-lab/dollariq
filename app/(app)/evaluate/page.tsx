"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { IconArrowRight, IconScale } from "@/components/Icons";
import TransactionForm from "@/components/TransactionForm";
import { Callout, MoneyInput, Progress } from "@/components/ui";
import { useData } from "@/lib/data";
import { evaluatePurchase, formatWeeks, VERDICT_TEXT, type PurchaseEvaluation } from "@/lib/evaluate";
import { isLiability } from "@/lib/finance";
import { money, parseAmount } from "@/lib/format";
import { useFinance } from "@/lib/useFinance";
import { EXPENSE_CATEGORIES } from "@/lib/types";

export default function EvaluatePage() {
  const data = useData();
  const f = useFinance();
  const [name, setName] = useState("");
  const [cost, setCost] = useState("");
  const [category, setCategory] = useState("Shopping");
  const [accountId, setAccountId] = useState(() => data.accounts.find((a) => a.type === "checking")?.id ?? data.accounts[0]?.id ?? "");
  const [submitted, setSubmitted] = useState<{ name: string; cost: number; category: string; accountId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const [logged, setLogged] = useState<{ name: string; cost: number } | null>(null);

  // Prefill from Smart Shopping links: /evaluate?name=…&cost=…
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const n = p.get("name");
    const c = p.get("cost");
    if (n) setName(n.slice(0, 80));
    if (c && Number(c) > 0) setCost(String(Number(c)));
  }, []);

  const categories = useMemo(
    () => Array.from(new Set([...data.budgets.map((b) => b.category), ...EXPENSE_CATEGORIES])),
    [data.budgets],
  );

  // Re-evaluates automatically if the user's data changes (e.g. they log the purchase).
  const result = useMemo(() => {
    if (!submitted) return null;
    return evaluatePurchase(
      { name: submitted.name, cost: submitted.cost, category: submitted.category, accountId: submitted.accountId || null },
      {
        accounts: data.accounts, transactions: data.transactions, budgets: data.budgets, goals: data.goals,
        emergencyMonthsTarget: data.profile?.emergency_months_target ?? 3, today: f.today, bills: data.bills,
      },
    );
  }, [submitted, data.accounts, data.transactions, data.budgets, data.goals, data.profile, data.bills, f.today]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const c = parseAmount(cost);
    if (!name.trim()) return setError("What are you thinking of buying?");
    if (!Number.isFinite(c) || c <= 0) return setError("Enter the price (greater than $0).");
    setError(null);
    setLogged(null);
    setSubmitted({ name: name.trim(), cost: c, category, accountId });
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Can I Buy This?</h1>
          <p>Before you buy, see exactly how a purchase would affect your budget, balances, emergency cushion and goals — and why.</p>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "minmax(0, 360px) minmax(0, 1fr)", alignItems: "start" }} id="eval-grid">
        <form className="card stack" data-tour="evaluate" onSubmit={submit} style={{ gap: 14, position: "sticky", top: 20 }}>
          <div className="row"><span className="brand-mark" style={{ width: 30, height: 30 }}><IconScale width={16} /></span><h2>The purchase</h2></div>
          <label className="field">What is it?<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Noise-cancelling headphones" maxLength={80} /></label>
          <label className="field">Price<MoneyInput value={cost} onChange={setCost} /></label>
          <label className="field">Category
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {categories.map((c) => <option key={c} value={c}>{c}{data.budgets.some((b) => b.category === c) ? "" : " (no budget)"}</option>)}
            </select>
          </label>
          <label className="field">I&apos;d pay with
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">Not sure yet</option>
              {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({money(f.balances[a.id] ?? 0)}{isLiability(a) ? " owed" : ""})</option>)}
            </select>
          </label>
          {error && <div className="form-error">{error}</div>}
          <button className="primary" type="submit" style={{ padding: "11px 16px" }}>Evaluate purchase <IconArrowRight width={16} /></button>
          {data.accounts.length === 0 && <p className="hint">Add accounts and budgets for a more complete picture.</p>}
        </form>

        <div>
          {logged ? (
            <div className="stack">
              <Callout kind="good" title={`Logged ${logged.name} (${money(logged.cost)})`}>
                Your budgets, account balances, dashboard and goal projections now include this purchase.
              </Callout>
              <div className="row wrap">
                <Link className="btn" href="/dashboard">View dashboard</Link>
                <Link className="btn" href="/budgets">View budgets</Link>
              </div>
            </div>
          ) : !result || !submitted ? <Explainer /> : <Result r={result} name={submitted.name} category={submitted.category} onLog={() => setLogging(true)} />}
        </div>
      </div>
      <style>{`@media (max-width: 900px) { #eval-grid { grid-template-columns: 1fr !important; } #eval-grid form { position: static !important; } }`}</style>

      {logging && submitted && (
        <TransactionForm
          onClose={() => setLogging(false)}
          onSaved={() => { setLogged({ name: submitted.name, cost: submitted.cost }); setSubmitted(null); setName(""); setCost(""); }}
          defaults={{ type: "expense", amount: submitted.cost, category: submitted.category, description: submitted.name, account_id: submitted.accountId || null }}
        />
      )}
    </>
  );
}

function Explainer() {
  return (
    <div className="card">
      <h2>How it works</h2>
      <p className="muted mt-8">DollarIQ checks the purchase against six parts of your finances:</p>
      <div className="grid g-2 mt-16">
        {[
          ["Budget", "Is there room left in this category this month?"],
          ["Account", "Will the account you pay from stay positive? On a credit card, how much more will you owe?"],
          ["Rest of the month", "After this, can you still cover what's left in all your budgets?"],
          ["Emergency cushion", "How many months of typical spending your cash covers, before and after."],
          ["Goals", "How much later each goal would be reached if unplanned money comes out of savings."],
          ["Context", "Hours of work it represents and how it compares to what you usually save."],
        ].map(([t, d]) => (
          <div key={t} style={{ background: "var(--surface-2)", borderRadius: 12, padding: 14 }}>
            <strong>{t}</strong>
            <p className="small muted mt-8">{d}</p>
          </div>
        ))}
      </div>
      <p className="small muted mt-16">
        Key idea: money already set aside in a budget is <b>planned</b>. Buying groceries within your grocery budget doesn&apos;t hurt your goals;
        an unplanned $300 purchase does. DollarIQ separates the two.
      </p>
    </div>
  );
}

function Impact({ title, from, to, fromLabel, toLabel, note, tone }: {
  title: string; from: string; to: string; fromLabel: string; toLabel: string; note?: React.ReactNode; tone?: "good" | "bad" | "warn";
}) {
  return (
    <div className="card">
      <div className="stat-label">{title}</div>
      <div className="impact">
        <div className="from num">{from}<small>{fromLabel}</small></div>
        <div className="arrow"><IconArrowRight width={18} /></div>
        <div className={`to num ${tone === "bad" ? "bad-text" : tone === "warn" ? "warn-text" : tone === "good" ? "good-text" : ""}`}>{to}<small>{toLabel}</small></div>
      </div>
      {note && <div className="small muted mt-12">{note}</div>}
    </div>
  );
}

function Result({ r, name, category, onLog }: { r: PurchaseEvaluation; name: string; category: string; onLog: () => void }) {
  const v = VERDICT_TEXT[r.verdict];
  const months = (n: number | null) => (n === null ? "—" : `${n.toFixed(1)} mo`);
  return (
    <div className="stack">
      <div className={`verdict ${r.verdict}`}>
        <div className="label">{name} · {money(r.cost)}</div>
        <h2>{v.label}</h2>
        <p>{v.summary}</p>
        {r.context.hoursOfWork !== null && (
          <p className="small" style={{ marginTop: 12 }}>
            ≈ {r.context.hoursOfWork < 1 ? "less than an hour" : `${Math.round(r.context.hoursOfWork)} hours`} of work at your average income
            {r.context.shareOfMonthlyIncome !== null && ` · ${Math.round(r.context.shareOfMonthlyIncome * 100)}% of a typical month's income`}
          </p>
        )}
      </div>

      <div className="card">
        <h2>Why</h2>
        <div className="stack mt-12" style={{ gap: 10 }}>
          {r.reasons.map((x, i) => <Callout key={i} kind={x.severity} title={x.title}>{x.detail}</Callout>)}
        </div>
      </div>

      <div className="grid g-2">
        {r.budget.hasBudget ? (
          <div className="card">
            <div className="stat-label">{category} budget left this month</div>
            <div className="impact">
              <div className="from num">{money(r.budget.remainingBefore)}<small>now</small></div>
              <div className="arrow"><IconArrowRight width={18} /></div>
              <div className={`to num ${r.budget.remainingAfter < 0 ? "bad-text" : ""}`}>{money(r.budget.remainingAfter)}<small>after</small></div>
            </div>
            <div className="mt-12"><Progress value={(r.budget.spent + r.cost) / r.budget.limit} status={r.budget.remainingAfter < 0 ? "over" : (r.budget.spent + r.cost) / r.budget.limit >= 0.8 ? "warning" : "ok"} /></div>
            <div className="small muted mt-8">{money(r.budget.plannedPortion)} planned · {money(r.budget.unplannedPortion)} unplanned</div>
          </div>
        ) : (
          <div className="card">
            <div className="stat-label">{category} budget</div>
            <p className="mt-8">No budget for this category — the whole {money(r.cost)} is unplanned.</p>
            <Link href="/budgets" className="small">Create a {category} budget →</Link>
          </div>
        )}
        {r.account ? (
          <Impact title={r.account.isCredit ? `${r.account.name} — balance owed` : `${r.account.name} balance`}
            from={money(r.account.before)} to={money(r.account.after)} fromLabel="now" toLabel="after"
            tone={r.account.insufficient ? "bad" : r.account.isCredit ? "warn" : undefined}
            note={r.account.isCredit ? "Pay the statement in full to avoid interest." : r.account.insufficient ? "This account would be overdrawn." : undefined} />
        ) : (
          <div className="card"><div className="stat-label">Paying account</div><p className="mt-8 muted">Choose an account to see its balance before and after.</p></div>
        )}
        <Impact title="Cash cushion after planned spending" from={money(r.coverage.bufferBefore)} to={money(r.coverage.bufferAfter)}
          fromLabel="now" toLabel="after" tone={r.coverage.bufferAfter < 0 ? "bad" : undefined}
          note={<>Cash on hand ({money(r.coverage.liquidAfter)} after) minus {money(r.coverage.plannedSpendingAfter)} still budgeted for the rest of the month{r.coverage.billsDue > 0 ? <>, including {money(r.coverage.billsDue)} in bills due before the month ends</> : null}.</>} />
        <Impact title="Emergency cushion" from={months(r.emergency.monthsBefore)} to={months(r.emergency.monthsAfter)}
          fromLabel="of expenses" toLabel="of expenses"
          tone={r.emergency.monthsAfter !== null && r.emergency.monthsAfter < r.emergency.targetMonths ? "warn" : undefined}
          note={r.emergency.monthsBefore === null ? "Add spending history to calculate this." : `Your target is ${r.emergency.targetMonths} months (change it in Settings).`} />
      </div>

      {r.goals.length > 0 && (
        <div className="card">
          <h2>Effect on your goals</h2>
          <p className="small muted mt-8">
            {r.budget.unplannedPortion > 0
              ? `If the unplanned ${money(r.budget.unplannedPortion)} came out of one goal's savings, here's how much later it would finish:`
              : "This purchase is covered by your budget, so your goals stay on schedule."}
          </p>
          <div className="list mt-8">
            {r.goals.map((g) => (
              <div className="list-row" key={g.id}>
                <span style={{ flex: 1 }}><strong>{g.name}</strong><span className="small muted"> · {g.contribution > 0 ? `${money(g.contribution, { cents: false })}/mo` : "no monthly amount"}</span></span>
                <span className={`pill ${r.budget.unplannedPortion === 0 ? "good" : g.delayWeeks === null ? "" : g.delayWeeks > 4.35 ? "warn" : "info"}`}>
                  {r.budget.unplannedPortion === 0 ? "No change" : g.delayWeeks === null ? "Can't estimate" : `+${formatWeeks(g.delayWeeks)}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {r.plan.monthsToSave !== null && r.plan.monthlySetAside !== null && (
        <Callout kind="info" title="A way to make it fit">
          Set aside {money(r.plan.monthlySetAside)} a month for {r.plan.monthsToSave} month{r.plan.monthsToSave === 1 ? "" : "s"} (out of the {money(r.average.net, { cents: false })} you typically save)
          {r.budget.plannedPortion > 0 ? `, plus the ${money(r.budget.plannedPortion)} already in your ${category} budget,` : ""} and you can buy it without dipping into your existing savings.
          Or check <Link href="/shopping?tab=compare">Smart Shopping</Link> for a lower price.
        </Callout>
      )}

      <div className="card row wrap between">
        <div>
          <strong>Decided to buy it?</strong>
          <p className="small muted">Log it as an expense and everything — budgets, balances, goals — updates.</p>
        </div>
        <div className="row">
          <Link className="btn" href={`/shopping?q=${encodeURIComponent(name)}`}>Compare prices</Link>
          <button className="primary" onClick={onLog}>Log this purchase</button>
        </div>
      </div>
    </div>
  );
}
