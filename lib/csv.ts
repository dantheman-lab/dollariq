/**
 * Build and download CSV files (opens in Excel, Numbers or Google Sheets).
 * toCSV is pure and unit tested; downloadCSV runs in the browser.
 */
type Cell = string | number | boolean | null | undefined;

/**
 * Quote a value when needed, and neutralize text that a spreadsheet would run as a formula
 * (cells starting with = + - @), so a transaction description can't become a formula.
 */
export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(headers: string[], rows: Cell[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}

export function downloadCSV(filename: string, headers: string[], rows: Cell[][]): void {
  // The byte-order mark lets Excel read accented characters correctly.
  const blob = new Blob(["﻿" + toCSV(headers, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
