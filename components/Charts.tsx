"use client";

import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { money } from "@/lib/format";
import { catColor } from "./ui";

const axis = { fontSize: 12, fill: "#7c8699" };
const kfmt = (v: number) => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : `$${Math.round(v)}`);

type TipPayload = { name?: string; value?: number; color?: string; payload?: Record<string, unknown> };
function Tip({ active, payload, label }: { active?: boolean; payload?: TipPayload[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      {label && <div style={{ fontWeight: 700, marginBottom: 4 }}>{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="row" style={{ gap: 6 }}>
          <span style={{ width: 8, height: 8, borderRadius: 2, background: p.color }} />
          <span className="muted">{p.name}</span>
          <strong style={{ marginLeft: "auto" }}>{money(Number(p.value))}</strong>
        </div>
      ))}
    </div>
  );
}

export function SpendingDonut({ data, total, onSelect, selected }: {
  data: { category: string; amount: number }[];
  total: number;
  onSelect?: (c: string | null) => void;
  selected?: string | null;
}) {
  const top = data.slice(0, 7);
  const rest = data.slice(7).reduce((s, d) => s + d.amount, 0);
  const rows = rest > 0 ? [...top, { category: "Everything else", amount: rest }] : top;
  const sel = rows.find((r) => r.category === selected);
  return (
    <div className="row wrap" style={{ gap: 20, alignItems: "center" }}>
      <div style={{ width: 200, height: 200, position: "relative", flex: "none" }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={rows} dataKey="amount" nameKey="category" innerRadius={62} outerRadius={92} paddingAngle={2} stroke="none"
              onClick={(d) => {
                const item = d as unknown as { category?: string; payload?: { category?: string } };
                const c = item.category ?? item.payload?.category ?? null;
                onSelect?.(c === selected ? null : c);
              }} style={{ cursor: onSelect ? "pointer" : "default" }}>
              {rows.map((r) => (
                <Cell key={r.category} fill={r.category === "Everything else" ? "#c6cbd4" : catColor(r.category)}
                  opacity={selected && selected !== r.category ? 0.35 : 1} />
              ))}
            </Pie>
            <Tooltip content={<Tip />} />
          </PieChart>
        </ResponsiveContainer>
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none", textAlign: "center" }}>
          <div>
            <div className="tiny muted">{sel ? sel.category : "Spent"}</div>
            <div style={{ fontWeight: 780, fontSize: 19 }} className="num">{money(sel ? sel.amount : total, { cents: false })}</div>
            {sel && total > 0 && <div className="tiny muted">{Math.round((sel.amount / total) * 100)}%</div>}
          </div>
        </div>
      </div>
      <div className="legend" style={{ flex: 1, minWidth: 180 }}>
        {rows.map((r) => (
          <button key={r.category} className="legend-row ghost" onClick={() => onSelect?.(r.category === selected ? null : r.category)}
            style={{ padding: "3px 6px", justifyContent: "flex-start", fontWeight: 500, opacity: selected && selected !== r.category ? 0.5 : 1 }}>
            <span className="sw" style={{ background: r.category === "Everything else" ? "#c6cbd4" : catColor(r.category) }} />
            <span>{r.category}</span>
            <span className="amt">{money(r.amount, { cents: false })}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function CashflowBars({ data }: { data: { label: string; income: number; expenses: number }[] }) {
  return (
    <div style={{ width: "100%", height: 250 }}>
      <ResponsiveContainer>
        <BarChart data={data} barGap={4} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#efede6" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={kfmt} width={48} />
          <Tooltip content={<Tip />} cursor={{ fill: "rgba(20,32,51,0.04)" }} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 13 }} />
          <Bar dataKey="income" name="Income" fill="#12a581" radius={[5, 5, 0, 0]} maxBarSize={28} />
          <Bar dataKey="expenses" name="Spending" fill="#173a5c" radius={[5, 5, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NetWorthArea({ data }: { data: { label: string; netWorth: number }[] }) {
  const negative = data.some((d) => d.netWorth < 0);
  return (
    <div style={{ width: "100%", height: 220 }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="nw" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#12a581" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#12a581" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#efede6" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} interval="preserveStartEnd" />
          <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={kfmt} width={52} domain={["auto", "auto"]} />
          {negative && <ReferenceLine y={0} stroke="#c2412d" strokeDasharray="4 4" />}
          <Tooltip content={<Tip />} />
          <Area type="monotone" dataKey="netWorth" name="Net worth" stroke="#0f8a6c" strokeWidth={2.5} fill="url(#nw)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GoalLines({ data, target, series }: {
  data: Record<string, number | string>[];
  target: number;
  series: { key: string; name: string; color: string; dashed?: boolean }[];
}) {
  return (
    <div style={{ width: "100%", height: 240 }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#efede6" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
          <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={kfmt} width={52} domain={[0, "auto"]} />
          <ReferenceLine y={target} ifOverflow="extendDomain" stroke="#7c8699" strokeDasharray="4 4" label={{ value: "Target", position: "insideTopLeft", fontSize: 11, fill: "#7c8699" }} />
          <Tooltip content={<Tip />} />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 13 }} />
          {series.map((s) => (
            <Line key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.5} dot={false}
              strokeDasharray={s.dashed ? "6 4" : undefined} connectNulls={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
