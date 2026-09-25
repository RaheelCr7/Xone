import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NOTIFICATION_EVENTS } from "@/lib/notificationEvents";

const SRC = path.resolve(import.meta.dirname, "..");
function walk(dir: string): string[] {
   return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "generated" || entry.name === "__tests__" ? [] : walk(full);
      return /\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
   });
}
function pages(dir: string, base = ""): string[] {
   return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? pages(path.join(dir, entry.name), `${base}/${entry.name}`) : entry.name === "page.tsx" ? [base || "/"] : []);
}
const ROUTES = pages(path.join(SRC, "app")).map((route) => new RegExp(`^${route.replace(/\[[^\]]+\]/g, "[^/]+")}$`));
const exists = (href: string) => ROUTES.some((pattern) => pattern.test(href.split("?")[0]));

interface Call { file: string; event: string; block: string }
const calls: Call[] = walk(SRC).flatMap((file) => {
   const text = fs.readFileSync(file, "utf8");
   const found: Call[] = [];
   const re = /notify\(\s*(?:"([A-Z_]+)"|[^,]+,\s*\{)/g;
   for (let m = re.exec(text); m; m = re.exec(text)) {
      const start = m.index;
      const block = text.slice(start, start + 900);
      found.push({ file: path.relative(SRC, file), event: m[1] ?? "(conditional)", block });
   }
   return found;
});

describe("F4 notification matrix (static review of every notify call)", () => {
   it("covers every Performance, Resource and Leave event and finds all call sites", () => {
      expect(calls.length).toBeGreaterThanOrEqual(24);
      for (const key of ["LEAVE_REQUESTED", "LEAVE_DECIDED", "LEAVE_CANCELLED", "SCORE_SUBMITTED", "SCORE_APPROVED", "RESOURCE_ASSIGNED", "RESOURCE_RELEASED"]) {
         expect(NOTIFICATION_EVENTS.some((event) => event.key === key), key).toBe(true);
      }
   });

   it("every literal link points to a page that exists", () => {
      const bad: string[] = [];
      for (const call of calls) {
         for (const m of call.block.matchAll(/link:\s*"([^"]+)"/g)) if (!exists(m[1])) bad.push(`${call.file}: ${m[1]}`);
         for (const m of call.block.matchAll(/link:\s*`([^`]+)`/g)) if (!exists(m[1].replace(/\$\{[^}]+\}/g, "1"))) bad.push(`${call.file}: ${m[1]}`);
      }
      expect(bad).toEqual([]);
   });

   it("notifications to a resource/employee never link to a page employees cannot open", () => {
      const employeeEvents = ["RESOURCE_ASSIGNED", "RESOURCE_FUTURE_ASSIGNMENT_SCHEDULED", "RESOURCE_RELEASE_SCHEDULED", "RESOURCE_RELEASE_CHANGED", "RESOURCE_MOVED", "RESOURCE_CANDIDATE_PROPOSED", "LEAVE_DECIDED"];
      const forbidden = /link:\s*"(\/resources|\/admin[^"]*|\/team\/360)"/;
      for (const call of calls.filter((c) => employeeEvents.includes(c.event))) {
         expect(call.block.split("notify(")[1]?.slice(0, 700) ?? "", `${call.file} ${call.event}`).not.toMatch(forbidden);
      }
   });

   it("no notification body carries a secret, token or free-text leave reason", () => {
      for (const call of calls) {
         const head = call.block.slice(0, 700);
         expect(head, `${call.file} ${call.event}`).not.toMatch(/passwordHash|temporaryPassword|confirmationToken|sessionToken|\$\{[^}]*password/i);
         if (call.event.startsWith("LEAVE_")) expect(head, call.event).not.toMatch(/\.reason|reason\}|\breason\b:/);
      }
   });

   it("in-app delivery is idempotent for lifecycle events that can be retried", () => {
      for (const call of calls.filter((c) => ["LEAVE_REQUESTED", "LEAVE_DECIDED", "LEAVE_CANCELLED", "RESOURCE_RELEASED", "REMINDER_UNSCORED_TEAM", "REMINDER_STALE_APPROVAL", "REMINDER_STALE_CONCERN"].includes(c.event))) {
         expect(call.block.slice(0, 900), `${call.file} ${call.event}`).toMatch(/idempotencyKey/);
      }
   });
});
