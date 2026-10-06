// Vitest setup — mock server-only module for tests
vi.mock("server-only", () => ({}));

// Mock prisma for unit tests that don't need DB
vi.mock("@/lib/prisma", () => ({
   prisma: {
      user: { findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn() },
      project: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn() },
      projectTeam: { findUnique: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn(), create: vi.fn(), count: vi.fn() },
      projectDevelopmentManagerPeriod: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), updateMany: vi.fn() },
      weeklyScore: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), upsert: vi.fn(), count: vi.fn() },
      reviewPeriod: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
      kpiTemplate: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), findFirst: vi.fn() },
      approvalStep: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
      skill: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn() },
      userSkill: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn() },
      userProjectScope: { findUnique: vi.fn(), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
      projectResourceAssignment: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
      department: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
      unit: { findMany: vi.fn().mockResolvedValue([]) },
      role: { findFirst: vi.fn() },
      resourceRequest: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
      resourceRequestCandidate: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
      concern: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), count: vi.fn() },
      leaveRequest: { findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn(), count: vi.fn().mockResolvedValue(0), create: vi.fn(), updateMany: vi.fn() },
      leaveType: { findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
      notification: { upsert: vi.fn(), create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn() },
      notificationSetting: { findUnique: vi.fn() },
      notificationPreference: { findUnique: vi.fn(), findMany: vi.fn(), upsert: vi.fn() },
      auditLog: { create: vi.fn() },
      aIInteraction: { create: vi.fn().mockResolvedValue({ id: 1 }), count: vi.fn().mockResolvedValue(0), updateMany: vi.fn() },
      $transaction: vi.fn(),
      $queryRaw: vi.fn(),
   },
}));
