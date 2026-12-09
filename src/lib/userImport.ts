/** Pure helpers shared by the Add user form (client) and the CSV import (server). */

const PASSWORD_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** Readable temporary password (no look-alike characters). `random` is injectable for tests. */
export function generateTempPassword(random: (max: number) => number = defaultRandom): string {
  let out = "";
  for (let i = 0; i < 10; i += 1) out += PASSWORD_ALPHABET[random(PASSWORD_ALPHABET.length)];
  return `${out.slice(0, 5)}-${out.slice(5)}9`;
}

function defaultRandom(max: number): number {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] % max;
}

/** "Ayesha Khan" -> "ayesha.khan", made unique against `taken` with a numeric suffix. */
export function suggestUsername(fullName: string, taken: ReadonlySet<string>): string {
  const base =
    fullName
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "") || "user";
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    if (!taken.has(`${base}${n}`)) return `${base}${n}`;
  }
}

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

/** RFC-4180-ish: quoted fields, escaped quotes, CRLF/LF, ignores blank lines. */
export function parseCsv(text: string): ParsedCsv {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");

  const endField = () => {
    row.push(field.trim());
    field = "";
  };
  const endRow = () => {
    endField();
    if (row.some((cell) => cell !== "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") endField();
    else if (ch === "\n") endRow();
    else if (ch !== "\r") field += ch;
  }
  if (field !== "" || row.length > 0) endRow();

  const [headers = [], ...body] = rows;
  return { headers, rows: body };
}

export type ImportField = "fullName" | "email" | "username" | "level" | "department" | "jobTitle" | "reportsTo";

const HEADER_ALIASES: Record<ImportField, string[]> = {
  fullName: ["name", "full name", "fullname", "person"],
  email: ["email", "e-mail", "email address"],
  username: ["username", "user name", "login"],
  level: ["level", "role", "employee role"],
  department: ["department", "dept", "team"],
  jobTitle: ["job title", "jobtitle", "title", "position"],
  reportsTo: ["reports to", "reportsto", "manager", "reporting to", "line manager"],
};

export function mapImportHeaders(headers: string[]): Partial<Record<ImportField, number>> {
  const map: Partial<Record<ImportField, number>> = {};
  headers.forEach((header, index) => {
    const key = header.trim().toLowerCase();
    for (const field of Object.keys(HEADER_ALIASES) as ImportField[]) {
      if (map[field] === undefined && HEADER_ALIASES[field].includes(key)) map[field] = index;
    }
  });
  return map;
}

export type ImportRow = Record<ImportField, string>;

export function toImportRows(parsed: ParsedCsv): ImportRow[] {
  const map = mapImportHeaders(parsed.headers);
  return parsed.rows.map((cells) => {
    const get = (field: ImportField) => (map[field] === undefined ? "" : (cells[map[field]!] ?? "").trim());
    return {
      fullName: get("fullName"),
      email: get("email"),
      username: get("username"),
      level: get("level"),
      department: get("department"),
      jobTitle: get("jobTitle"),
      reportsTo: get("reportsTo"),
    };
  });
}

export interface ImportResult {
  created: { row: number; fullName: string; username: string; password: string }[];
  errors: { row: number; message: string }[];
}

export const IMPORT_TEMPLATE = "Name,Email,Level,Department,Job title,Reports to\nAyesha Khan,ayesha@example.com,Developer,Engineering,Backend Engineer,sara.ali\n";
