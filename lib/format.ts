import { parseISODate } from "./finance";

export function money(n: number, opts: { cents?: boolean; sign?: boolean } = {}): string {
  const cents = opts.cents ?? true;
  const s = Math.abs(n).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  });
  if (n < 0) return `−${s}`;
  return opts.sign && n > 0 ? `+${s}` : s;
}

export function shortDate(iso: string): string {
  return parseISODate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function longDate(iso: string): string {
  return parseISODate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function pct(n: number, digits = 0): string {
  return `${(n * 100).toFixed(digits)}%`;
}

/** Parse a user-typed amount like "$1,234.50" → 1234.5. NaN when invalid. */
export function parseAmount(v: string): number {
  const cleaned = v.replace(/[$,\s]/g, "");
  if (cleaned === "" || !/^-?\d*\.?\d*$/.test(cleaned)) return NaN;
  return Math.round(Number(cleaned) * 100) / 100;
}

export function durationMonths(months: number): string {
  if (months < 1) return `${Math.max(1, Math.round(months * 4.345))} wk`;
  if (months < 24) return `${Math.round(months * 10) / 10} mo`;
  return `${(months / 12).toFixed(1)} yr`;
}
