import { describe, expect, it } from "vitest";
import { csvCell, toCSV } from "../lib/csv";

describe("CSV", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell('Rent, December')).toBe('"Rent, December"');
    expect(csvCell('5" sub')).toBe('"5"" sub"');
    expect(csvCell(12.5)).toBe("12.5");
    expect(csvCell(null)).toBe("");
  });
  it("stops text from running as a spreadsheet formula", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("-5")).toBe("'-5");
    expect(csvCell(-5)).toBe("-5"); // real numbers stay numbers
  });
  it("builds rows with a header", () => {
    expect(toCSV(["Date", "Amount"], [["2026-12-01", 900]])).toBe("Date,Amount\r\n2026-12-01,900");
  });
});
