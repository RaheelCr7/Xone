import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { GET } from "./route";

describe("GET /api/health", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reports ok with booleans only when the database answers and no migration is pending", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ 1: 1 }] as never).mockResolvedValueOnce([{ pending: 0 }] as never);
    const response = await GET();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ status: "ok", database: true, migrationsPending: false });
    expect(Object.values(body).every((value) => typeof value === "boolean" || typeof value === "number" || typeof value === "string")).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/mysql|password|secret/i);
  });

  it("is degraded with a pending migration and 503 without a database", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ 1: 1 }] as never).mockResolvedValueOnce([{ pending: 2 }] as never);
    expect(await (await GET()).json()).toMatchObject({ status: "degraded", migrationsPending: true });
    vi.mocked(prisma.$queryRaw).mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
    const down = await GET();
    expect(down.status).toBe(503);
    expect(await down.json()).toMatchObject({ status: "degraded", database: false });
  });
});
