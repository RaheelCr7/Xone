import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migrations = path.resolve(import.meta.dirname, "../../prisma/migrations");
const viewSql = fs
  .readdirSync(migrations)
  .filter((dir) => dir.includes("service_desk_identity_views"))
  .map((dir) => fs.readFileSync(path.join(migrations, dir, "migration.sql"), "utf8"))
  .join("\n");

describe("IT Service Desk identity views (contract v1)", () => {
  it("defines every versioned view the desk reads", () => {
    for (const view of ["meta", "user", "department", "unit", "admin_role", "holiday"]) {
      expect(viewSql).toContain(`CREATE OR REPLACE VIEW \`sd_identity_v1_${view}\``);
    }
  });

  it("never exposes secrets or contact data beyond the whitelist", () => {
    const code = viewSql.replace(/--.*$/gm, ""); // comments may mention the forbidden names
    for (const forbidden of ["passwordHash", "phoneNumber", "profileImage", "bootstrapKey", "SELECT *"]) {
      expect(code).not.toContain(forbidden);
    }
  });

  it("only selects from the intended base tables", () => {
    const code = viewSql.replace(/--.*$/gm, "");
    const tables = [...code.matchAll(/FROM `([A-Za-z]+)`/g)].map((m) => m[1]).sort();
    expect(tables).toEqual(["AdminRole", "Department", "Holiday", "Unit", "User"]);
  });
});
