import { describe, expect, it } from "vitest";
import { z } from "zod";
import { field, formDataToObject, parseForm } from "./forms";

const form = (values: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [key, value] of Object.entries(values)) for (const v of Array.isArray(value) ? value : [value]) f.append(key, v);
  return f;
};

describe("parseForm", () => {
  const schema = z.object({
    fullName: field.text("Name is required."),
    email: field.optionalEmail("Enter a valid email address."),
    roleId: field.id("Choose a level."),
    reportsToId: field.optionalId(),
    jobTitle: field.optionalText(),
    portion: field.oneOfOr(["FULL_DAY", "FIRST_HALF"], "FULL_DAY"),
    digest: field.checkbox(),
    start: field.isoDate("Choose a start date."),
  });

  it("returns typed data, treating blanks as missing and coercing ids", () => {
    const parsed = parseForm(schema, form({ fullName: "  Ayesha Khan ", email: "", roleId: "12", reportsToId: "", jobTitle: " ", portion: "FIRST_HALF", digest: "on", start: "2026-10-26" }));
    expect(parsed).toEqual({ ok: true, data: { fullName: "Ayesha Khan", email: null, roleId: 12, reportsToId: null, jobTitle: null, portion: "FIRST_HALF", digest: true, start: "2026-10-26" } });
  });

  it("reports the first problem with its field, in the schema's order", () => {
    expect(parseForm(schema, form({ fullName: "", roleId: "x", start: "" }))).toEqual({ ok: false, error: "Name is required.", field: "fullName" });
    expect(parseForm(schema, form({ fullName: "A", email: "not-an-email", roleId: "3", start: "2026-01-01" }))).toEqual({ ok: false, error: "Enter a valid email address.", field: "email" });
    expect(parseForm(schema, form({ fullName: "A", roleId: "", start: "2026-01-01" }))).toMatchObject({ ok: false, error: "Choose a level.", field: "roleId" });
    expect(parseForm(schema, form({ fullName: "A", roleId: "0", start: "2026-01-01" }))).toMatchObject({ ok: false, field: "roleId" });
    expect(parseForm(schema, form({ fullName: "A", roleId: "2", start: "26/10/2026" }))).toMatchObject({ ok: false, error: "Choose a start date.", field: "start" });
  });

  it("falls back for an unexpected choice and treats an absent checkbox as false", () => {
    const parsed = parseForm(schema, form({ fullName: "A", roleId: "2", portion: "WHOLE_WEEK", start: "2026-01-01" }));
    expect(parsed).toMatchObject({ ok: true, data: { portion: "FULL_DAY", digest: false } });
  });

  it("keeps repeated names as arrays", () => {
    expect(formDataToObject(form({ event: ["a", "b"], single: "x" }))).toEqual({ event: ["a", "b"], single: "x" });
    const list = z.object({ event: z.array(z.string()).default([]) });
    expect(parseForm(list, form({ event: ["a", "b"] }))).toEqual({ ok: true, data: { event: ["a", "b"] } });
  });
});
