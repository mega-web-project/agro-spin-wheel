import type { EmployeeInput, GiftInput } from "./data";

/** RFC 4180-style CSV parser (quotes, escaped quotes, CRLF, embedded newlines). */
export function parseCsv(text: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c.length));
}

const HEADER_ALIASES: Record<keyof EmployeeInput, string[]> = {
  name: ["name", "full name", "fullname", "employee", "employee name", "staff name"],
  department: ["department", "dept", "division", "unit", "team"],
  employeeCode: ["code", "employee code", "employee id", "staff id", "id", "emp id", "employee no", "staff no"],
  email: ["email", "e-mail", "email address", "mail"],
};

function detectDelimiter(firstLine: string) {
  const counts = [",", ";", "\t", "|"].map((d) => [d, firstLine.split(d).length] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 1 ? counts[0][0] : ",";
}

/**
 * Parses either a CSV (with optional header row) or bulk text.
 * Bulk text: one employee per line, optionally "Name, Department".
 */
export function parseEmployees(text: string): EmployeeInput[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const firstLine = trimmed.split(/\r?\n/)[0];
  const delimiter = detectDelimiter(firstLine);
  const rows = parseCsv(trimmed, delimiter);
  if (!rows.length) return [];

  const header = rows[0].map((h) => h.toLowerCase().replace(/[_]/g, " ").trim());
  const map: Partial<Record<keyof EmployeeInput, number>> = {};
  (Object.keys(HEADER_ALIASES) as (keyof EmployeeInput)[]).forEach((k) => {
    const idx = header.findIndex((h) => HEADER_ALIASES[k].includes(h));
    if (idx >= 0) map[k] = idx;
  });
  // Also support "first name" + "last name" columns.
  const first = header.findIndex((h) => ["first name", "firstname", "given name"].includes(h));
  const last = header.findIndex((h) => ["last name", "lastname", "surname", "family name"].includes(h));
  const hasHeader = map.name !== undefined || (first >= 0 && last >= 0);

  if (hasHeader) {
    return rows.slice(1).map((r) => ({
      name: map.name !== undefined ? r[map.name] ?? "" : `${r[first] ?? ""} ${r[last] ?? ""}`.trim(),
      department: map.department !== undefined ? r[map.department] : undefined,
      employeeCode: map.employeeCode !== undefined ? r[map.employeeCode] : undefined,
      email: map.email !== undefined ? r[map.email] : undefined,
    }));
  }
  // Headerless: name[, department[, code[, email]]]
  return rows.map((r) => ({ name: r[0] ?? "", department: r[1], employeeCode: r[2], email: r[3] }));
}

export function parseGifts(text: string): GiftInput[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const firstLine = trimmed.split(/\r?\n/)[0];
  const delimiter = detectDelimiter(firstLine);
  const rows = parseCsv(trimmed, delimiter);
  if (!rows.length) return [];

  const header = rows[0].map((h) => h.toLowerCase().replace(/[_]/g, " ").trim());
  const nameAliases = ["name", "gift", "gift name", "prize", "prize name"];
  const descriptionAliases = ["description", "details", "detail", "gift description"];
  const quantityAliases = ["quantity", "qty", "stock", "units", "count"];
  const nameIndex = header.findIndex((h) => nameAliases.includes(h));
  const descriptionIndex = header.findIndex((h) => descriptionAliases.includes(h));
  const quantityIndex = header.findIndex((h) => quantityAliases.includes(h));
  const hasHeader = nameIndex >= 0 || quantityIndex >= 0;

  const dataRows = hasHeader ? rows.slice(1) : rows;
  return dataRows.map((r) => {
    const name = hasHeader ? r[nameIndex] ?? "" : r[0] ?? "";
    const description = hasHeader
      ? (descriptionIndex >= 0 ? r[descriptionIndex] : undefined)
      : r[1];
    const quantityText = hasHeader
      ? (quantityIndex >= 0 ? r[quantityIndex] : "1")
      : r[2] || "1";
    const quantity = Number(quantityText);
    return {
      name,
      description: description?.trim() || undefined,
      quantity: Number.isInteger(quantity) ? quantity : 0,
    };
  });
}
