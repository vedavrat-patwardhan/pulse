import { describe, expect, it } from "vitest";
import { CSV_BOM, cellText, csvLine, escapeCsvCell } from "@/modules/export/domain/csv";

describe("escapeCsvCell", () => {
  it("leaves plain text alone", () => {
    expect(escapeCsvCell("hello")).toBe("hello");
    expect(escapeCsvCell(12.5)).toBe("12.5");
    expect(escapeCsvCell(false)).toBe("false");
  });

  it("writes missing values as empty, never 0 or null", () => {
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
    expect(escapeCsvCell(0)).toBe("0");
  });

  it("quotes commas, quotes and line breaks, doubling embedded quotes", () => {
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(escapeCsvCell("a\r\nb")).toBe('"a\r\nb"');
  });

  it("serialises dates as ISO UTC and objects as JSON", () => {
    expect(cellText(new Date("2026-11-30T05:30:00.000Z"))).toBe("2026-11-30T05:30:00.000Z");
    expect(escapeCsvCell({ a: 1 })).toBe('"{""a"":1}"');
    expect(escapeCsvCell(["x", "y"])).toBe('"[""x"",""y""]"');
  });

  it("keeps unicode intact", () => {
    expect(escapeCsvCell("पल्स ☀")).toBe("पल्स ☀");
  });
});

describe("csvLine", () => {
  it("ends records with CRLF", () => {
    expect(csvLine(["a", "b,c", null])).toBe('a,"b,c",\r\n');
  });

  it("starts the file with a BOM for Excel", () => {
    expect(CSV_BOM).toBe("﻿");
    expect((CSV_BOM + csvLine(["id"])).charCodeAt(0)).toBe(0xfeff);
  });
});

describe("CSV injection", () => {
  it("prefixes string cells that start with a formula character", () => {
    expect(escapeCsvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(escapeCsvCell("+1")).toBe("'+1");
    expect(escapeCsvCell("-1+2")).toBe("'-1+2");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
    expect(escapeCsvCell("\tx")).toBe("'\tx");
    expect(escapeCsvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
  });
  it("leaves numbers, dates and ordinary text alone", () => {
    expect(escapeCsvCell(-12.5)).toBe("-12.5");
    expect(escapeCsvCell(new Date("2026-12-01T00:00:00Z"))).toBe("2026-12-01T00:00:00.000Z");
    expect(escapeCsvCell("morning = good")).toBe("morning = good");
    expect(escapeCsvCell("")).toBe("");
  });
});
