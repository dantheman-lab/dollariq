"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CashflowBars, NetWorthArea, SpendingDonut } from "@/components/Charts";
import { IconArrowRight, IconPlus, IconScale, IconSpark } from "@/components/Icons";
import TransactionForm from "@/components/TransactionForm";
import { CatDot, Progress, useToast } from "@/components/ui";
import { useSampleData } from "@/components/useSampleData";
import { useTour } from "@/components/Tour";
import { addDays, upcoming } from "@/lib/bills";
import { useData } from "@/lib/data";
import {
  addMonths, daysInMonth, monthLabel, monthlyHistory, netWorthProjection, projectGoal, spendingPace, todayISO,
} from "@/lib/finance";
import { money, pct, shortDate } from "@/lib/format";
import { useFinance } from "@/lib/useFinance";

export default function Dashboard() {
  const { transactions, accounts, goals, profile, bills, billsMissing } = useData();
  const dueSoon = useMemo(() => upcoming(bills, todayISO(), addDays(todayISO(), 14)), [bills]);
  const f = useFinance();
  const [adding, setAdding] = useState(false);
  const [selectedCat, setSelectedCat] = useState<string | null>(null);

  const history = useMemo(() => monthlyHistory(transactions, f.month, 6), [transactions, f.month]);
  const projection = useMemo(
    () => netWorthProjection(f.totals.netWorth, f.average.net, 12, f.month).map((p) => ({ label: monthLabel(p.month, "short"), netWorth: p.netWorth })),
    [f.totals.netWorth, f.average.net, f.month],
  );
  const insights = useMemo(() => buildInsights(f, transactions), [f, transactions]);

  if (accounts.length === 0 && transactions.length === 0) return <Welcome name={profile?.display_name} onAdd={() => setAdding(true)} adding={adding} close={() => setAdding(false)} />;

  const recent = transactions.filter((t) => !selectedCat || (t.category === selectedCat && t.date.startsWith(f.month))).slice(0, 7);
  const watch = [...f.statuses].sort((a, b) => b.pct - a.pct).slice(0, 5);
  const activeGoals = goals.map((g) => ({ g, p: projectGoal(g, f.today) }));
  const dayOfMonth = Number(f.today.slice(8, 10));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greeting()}{profile?.display_name ? `, ${profile.display_name}` : ""}</h1>
          <p>Here&apos;s where your money stands for {monthLabel(f.month)}.</p>
        </div>
        <div className="page-actions">
          <Link href="/evaluate" className="btn"><IconScale width={16} /> Can I buy this?</Link>
          <button className="primary" onClick={() => setAdding(true)}><IconPlus width={16} /> Add transaction</button>
        </div>
      </div>

      <div className="grid g-4" data-tour="kpis">
        <div className="card stat hero">
          <div className="stat-label">Net worth</div>
          <div className="stat-value">{money(f.totals.netWorth)}</div>
          <div className="stat-sub">{money(f.totals.liquid)} cash · {money(f.totals.liabilities)} owed</div>
        </div>
        <div className="card stat">
          <div className="stat-label">Income this month</div>
          <div className="stat-value good-text">{money(f.summary.income)}</div>
          <div className="stat-sub">{f.average.basis === "complete" ? `Typical month: ${money(f.average.income, { cents: false })}` : "Building your history"}</div>
        </div>
        <div className="card stat">
          <div className="stat-label">Spent this month</div>
          <div className="stat-value">{money(f.summary.expenses)}</div>
          <div className="stat-sub">
            {f.average.basis === "complete" && f.average.expenses > 0
              ? `${pct(f.summary.expenses / f.average.expenses)} of a typical month · day ${dayOfMonth}/${daysInMonth(f.month)}`
              : `Net ${money(f.summary.net, { sign: true })}`}
          </div>
        </div>
        <div className="card stat">
          <div className="stat-label">Left in budgets</div>
          <div className="stat-value">{f.statuses.length ? money(f.budget.remaining) : "—"}</div>
          <div className="stat-sub">
            {f.statuses.length ? <>of {money(f.budget.limit, { cents: false })} budgeted</> : <Link href="/budgets">Set up budgets →</Link>}
          </div>
        </div>
      </div>

      {insights.length > 0 && (
        <div className="card mt-16" style={{ background: "linear-gradient(90deg, #e3f4ee, #fff)", borderColor: "#cfe9df" }}>
          <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
            <span className="brand-mark" style={{ width: 30, height: 30, flex: "none" }}><IconSpark width={16} /></span>
            <div style={{ display: "grid", gap: 4 }}>
              <strong>DollarIQ insights</strong>
              {insights.map((s, i) => <span key={i} className="small" style={{ color: "#24413a" }}>{s}</span>)}
            </div>
          </div>
        </div>
      )}

      <div className="grid g-main mt-16">
        <div className="card" data-tour="donut">
          <div className="card-head">
            <h2>Where your money went</h2>
            <span className="tiny muted">{monthLabel(f.month)} · click a category</span>
          </div>
          {f.summary.byCategory.length ? (
            <SpendingDonut data={f.summary.byCategory} total={f.summary.expenses} selected={selectedCat} onSelect={setSelectedCat} />
          ) : (
            <p className="muted">No spending recorded this month yet.</p>
          )}
        </div>
        <div className="stack">
        <div className="card">
          <div className="card-head"><h2>Budget watch</h2><Link href="/budgets">All budgets</Link></div>
          {watch.length === 0 ? (
            <p className="muted small">No budgets yet. <Link href="/budgets">Create one</Link> to track limits.</p>
          ) : (
            <div className="stack" style={{ gap: 14 }}>
              {watch.map((s) => (
                <div key={s.id}>
                  <div className="row between small">
                    <strong>{s.category}</strong>
                    <span className={s.status === "over" ? "bad-text" : "muted"}>
                      {s.remaining < 0 ? `${money(-s.remaining)} over` : `${money(s.remaining)} left`}
                    </span>
                  </div>
                  <div className="mt-8"><Progress value={s.pct} status={s.status} /></div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="card" data-tour="bills">
          <div className="card-head"><h2>Upcoming bills</h2><Link href="/bills">All bills</Link></div>
          {billsMissing ? (
            <p className="muted small">Bills need a one-time database update. See the Bills page.</p>
          ) : dueSoon.length === 0 ? (
            <p className="muted small">{bills.length ? "Nothing due in the next 2 weeks." : <>Add rent, your phone plan and subscriptions on the <Link href="/bills">Bills</Link> page so purchases never eat into them.</>}</p>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {dueSoon.slice(0, 4).map((i) => (
                <div key={`${i.bill.id}-${i.date}`} className="row between small">
                  <span className="row" style={{ gap: 8, minWidth: 0 }}><CatDot category={i.bill.category} /><strong>{i.bill.name}</strong></span>
                  <span className={i.overdue ? "bad-text" : "muted"}>{money(i.bill.amount)} · {i.overdue ? "overdue" : shortDate(i.date)}</span>
                </div>
              ))}
              <div className="tiny muted">{money(dueSoon.reduce((t, i) => t + i.bill.amount, 0))} due in the next 14 days</div>
            </div>
          )}
        </div>
        </div>
      </div>

      <div className="grid g-main mt-16">
        <div className="card">
          <div className="card-head"><h2>Income vs. spending</h2><span className="tiny muted">Last 6 months</span></div>
          <CashflowBars data={history.map((h) => ({ label: monthLabel(h.month, "short"), income: h.income, expenses: h.expenses }))} />
        </div>
        <div className="card">
          <div className="card-head"><h2>Goals</h2><Link href="/goals">Manage</Link></div>
          {activeGoals.length === 0 ? (
            <p className="muted small">No goals yet. <Link href="/goals">Set a savings goal</Link> and DollarIQ will project when you&apos;ll reach it.</p>
          ) : (
            <div className="stack" style={{ gap: 14 }}>
              {activeGoals.slice(0, 4).map(({ g, p }) => (
                <div key={g.id}>
                  <div className="row between small">
                    <strong>{g.name}</strong>
                    <span className={`pill ${p.status === "complete" || p.status === "on-track" ? "good" : p.status === "no-plan" ? "" : "warn"}`}>
                      {p.status === "complete" ? "Done" : p.status === "on-track" ? "On track" : p.status === "behind" ? "Behind" : p.status === "past-due" ? "Past due" : "No plan"}
                    </span>
                  </div>
                  <div className="mt-8"><Progress value={p.pct} /></div>
                  <div className="row between tiny muted mt-8">
                    <span>{money(p.saved, { cents: false })} of {money(g.target_amount, { cents: false })}</span>
                    <span>{p.projectedDate && !p.complete ? `ETA ${shortDate(p.projectedDate)} ${p.projectedDate.slice(0, 4)}` : ""}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid g-main mt-16">
        <div className="card">
          <div className="card-head">
            <h2>Net worth outlook</h2>
            <span className="tiny muted">
              {f.average.basis === "none" ? "Needs history" : `If you keep netting ${money(f.average.net, { sign: true, cents: false })}/month`}
            </span>
          </div>
          <NetWorthArea data={projection} />
          <p className="tiny muted">Projection assumes your average monthly income minus spending{f.average.basis === "complete" ? ` from the last ${f.average.monthsUsed} complete month(s)` : " (based on limited data)"} continues. It ignores interest and investment returns.</p>
        </div>
        <div className="card">
          <div className="card-head">
            <h2>{selectedCat ? `${selectedCat} this month` : "Recent activity"}</h2>
            {selectedCat ? <button className="sm ghost" onClick={() => setSelectedCat(null)}>Show all</button> : <Link href="/transactions">See all</Link>}
          </div>
          <div className="list">
            {recent.length === 0 && <p className="muted small">Nothing here yet.</p>}
            {recent.map((t) => (
              <div key={t.id} className="list-row">
                <CatDot category={t.category} size={32} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.description || t.category}</div>
                  <div className="tiny muted">{shortDate(t.date)} · {t.type === "transfer" ? "Transfer" : t.category}</div>
                </div>
                <strong className={`num ${t.type === "income" ? "good-text" : ""}`}>
                  {t.type === "income" ? "+" : t.type === "expense" ? "−" : ""}{money(t.amount)}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      {adding && <TransactionForm onClose={() => setAdding(false)} />}
    </>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

type F = ReturnType<typeof useFinance>;
function buildInsights(f: F, txns: Parameters<typeof monthlyHistory>[0]): string[] {
  const out: string[] = [];
  const day = Number(f.today.slice(8, 10));
  // Pace: compare with what was typically spent by this day in past months.
  const pace = spendingPace(txns, f.today);
  if (pace && pace.typicalByNow > 0) {
    const diff = pace.soFar - pace.typicalByNow;
    if (diff > 50 && diff / pace.typicalByNow > 0.15)
      out.push(`You've spent ${money(pace.soFar, { cents: false })} so far — ${money(diff, { cents: false })} more than usual by day ${day}.`);
    else if (diff < -50 && day >= 7)
      out.push(`You're ${money(-diff, { cents: false })} under your usual spending for this point in the month.`);
  }
  // Category above 3-month average.
  const hist = monthlyHistory(txns, addMonths(f.month, -1), 3);
  let worst: { cat: string; diff: number; avg: number } | null = null;
  for (const c of f.summary.byCategory) {
    const avg = hist.reduce((s, h) => s + (h.byCategory.find((x) => x.category === c.category)?.amount ?? 0), 0) / 3;
    if (avg > 20 && c.amount > avg * 1.2 && (!worst || c.amount - avg > worst.diff)) worst = { cat: c.category, diff: c.amount - avg, avg };
  }
  if (worst) out.push(`${worst.cat} is already ${money(worst.diff, { cents: false })} above your 3-month average of ${money(worst.avg, { cents: false })}.`);
  const over = f.statuses.filter((s) => s.status === "over");
  if (over.length) out.push(`Over budget in ${over.map((o) => o.category).join(", ")}. Consider moving money from a category with room left.`);
  if (f.average.basis === "complete" && f.average.income > 0) {
    const rate = f.average.net / f.average.income;
    out.push(rate > 0 ? `You typically save ${pct(rate)} of your income (${money(f.average.net, { cents: false })}/month).` : "Lately you've been spending more than you earn — your budgets are the place to start.");
  }
  return out.slice(0, 3);
}

function Welcome({ name, onAdd, adding, close }: { name?: string | null; onAdd: () => void; adding: boolean; close: () => void }) {
  const { load, busy } = useSampleData();
  const toast = useToast();
  const tour = useTour();
  return (
    <>
      <div className="page-head"><div><h1>Welcome to DollarIQ{name ? `, ${name}` : ""}</h1><p>Let&apos;s get your money picture set up. It takes about five minutes.</p></div></div>
      <div className="grid g-3">
        {[
          { n: 1, t: "Add your accounts", d: "Checking, savings and credit cards with today's balances.", href: "/accounts" },
          { n: 2, t: "Set monthly budgets", d: "Pick limits for groceries, dining, housing and more.", href: "/budgets" },
          { n: 3, t: "Create a goal", d: "An emergency fund, a trip, a laptop — anything you're saving for.", href: "/goals" },
        ].map((s) => (
          <Link key={s.n} href={s.href} className="card" style={{ color: "inherit", textDecoration: "none" }}>
            <span className="pill brand">Step {s.n}</span>
            <h2 className="mt-12">{s.t}</h2>
            <p className="muted small mt-8">{s.d}</p>
            <span className="small mt-12 row" style={{ color: "var(--brand)", fontWeight: 650 }}>Start <IconArrowRight width={14} /></span>
          </Link>
        ))}
      </div>
      <div className="card mt-16 row wrap between">
        <div>
          <h2>Just exploring?</h2>
          <p className="muted small mt-8">Load a realistic sample (a student with a campus job, rent, a credit card and three goals). You can clear it anytime in Settings.</p>
        </div>
        <div className="row">
          <button onClick={onAdd}><IconPlus width={16} /> Add a transaction</button>
          <button className="primary" disabled={busy} onClick={async () => { try { await load(); toast("Sample data loaded"); tour.start(); } catch (e) { toast(e instanceof Error ? e.message : "Couldn't load sample data", "error"); } }}>
            {busy ? "Loading…" : "Load sample data & take the tour"}
          </button>
        </div>
      </div>
      {adding && <TransactionForm onClose={close} />}
    </>
  );
}
