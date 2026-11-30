// RFC 4180 CSV. Pure.

/** Excel only detects UTF-8 when the file starts with a byte order mark. */
export const CSV_BOM = "﻿";

/** One cell as text: null and undefined are empty, never "null" or 0. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value);
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
}

/** Quotes a cell when it holds a comma, quote, CR or LF; doubles embedded quotes. */
export function escapeCsvCell(value: unknown): string {
  const text = cellText(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** A record terminated by CRLF, as the RFC asks. */
export function csvLine(cells: readonly unknown[]): string {
  return `${cells.map(escapeCsvCell).join(",")}\r\n`;
}
