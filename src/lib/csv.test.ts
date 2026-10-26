import { describe, expect, it } from "vitest";
import { escapeCsvCell, toCsv } from "./csv";

describe("escapeCsvCell", () => {
  it("neutralises every formula trigger, including a leading tab", () => {
    for (const hostile of ["=1+1", "+cmd", "-cmd", "@SUM(A1)", "\t=1+1"]) {
      expect(escapeCsvCell(hostile).replace(/^"/, "")).toMatch(/^'/);
    }
  });
  it("quotes cells with commas, quotes or tabs and leaves plain values alone", () => {
    expect(escapeCsvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(escapeCsvCell("plain")).toBe("plain");
    expect(escapeCsvCell(42)).toBe("42");
  });
  it("flattens newlines", () => {
    expect(escapeCsvCell("a\r\nb\nc")).toBe("a b c");
  });
});

describe("toCsv", () => {
  it("writes a header row and CRLF line endings", () => {
    expect(toCsv(["A", "B"], [["1", "x,y"]])).toBe('A,B\r\n1,"x,y"\r\n');
  });
});
