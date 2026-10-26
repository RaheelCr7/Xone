/** Encodes spreadsheet-hostile data as a literal CSV cell. */
export function escapeCsvCell(value: string | number): string {
  let str = String(value).replace(/\r\n|\r|\n/g, " ");
  // Spreadsheet programs evaluate leading formula markers even in a quoted CSV
  // field, and skip a leading tab before looking for one (carriage returns were
  // flattened above). Prefix an apostrophe so the import is unambiguously literal data.
  if (/^[=+\-@\t]/.test(str)) str = `'${str}`;
  if (/[",\t]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function toCsv(headers: string[], rows: (string | number)[][]): string {
  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(","));
  return lines.join("\r\n") + "\r\n";
}
