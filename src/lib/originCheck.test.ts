import { describe, expect, it } from "vitest";
import { isSameOrigin } from "./originCheck";

const h = (o: Record<string, string>) => ({ get: (n: string) => o[n.toLowerCase()] ?? null });

describe("isSameOrigin", () => {
  it("accepts an Origin that matches Host or X-Forwarded-Host", () => {
    expect(isSameOrigin(h({ origin: "https://xd.example.com", host: "xd.example.com" }))).toBe(true);
    expect(isSameOrigin(h({ origin: "https://xd.example.com", host: "127.0.0.1:3000", "x-forwarded-host": "xd.example.com" }))).toBe(true);
  });
  it("rejects a missing, foreign or malformed Origin", () => {
    expect(isSameOrigin(h({ host: "xd.example.com" }))).toBe(false);
    expect(isSameOrigin(h({ origin: "https://evil.com", host: "xd.example.com" }))).toBe(false);
    expect(isSameOrigin(h({ origin: "not a url", host: "xd.example.com" }))).toBe(false);
  });
});
