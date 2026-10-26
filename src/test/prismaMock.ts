import { vi } from "vitest";

/**
 * A Prisma client stand-in for unit tests: every model and method exists without being listed, each method is a
 * `vi.fn()` the test can program, and every call is recorded so a test can assert that nothing touched the database.
 *
 *   vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: 7 } as never);
 *   expect(prismaCalls()).toEqual([]);
 */
type Fn = ReturnType<typeof vi.fn>;

const calls: string[] = [];
const defaults: Record<string, () => unknown> = {
  "unit.findMany": () => [],
  "leaveRequest.findMany": () => [],
  "leaveRequest.count": () => 0,
  "leaveType.findMany": () => [],
  "projectDevelopmentManagerPeriod.findMany": () => [],
  "userProjectScope.findMany": () => [],
  "aIInteraction.create": () => ({ id: 1 }),
  "aIInteraction.count": () => 0,
};

function methodMock(path: string): Fn {
  const fn = vi.fn(() => {
    calls.push(path);
    const fallback = defaults[path];
    return fallback ? Promise.resolve(fallback()) : undefined;
  });
  return fn;
}

function modelProxy(model: string): Record<string, Fn> {
  const methods = new Map<string, Fn>();
  return new Proxy({} as Record<string, Fn>, {
    get(_target, prop) {
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (!methods.has(prop)) methods.set(prop, methodMock(`${model}.${prop}`));
      return methods.get(prop)!;
    },
  });
}

export function createPrismaMock() {
  const models = new Map<string, Record<string, Fn>>();
  const topLevel = new Map<string, Fn>();
  return new Proxy({} as Record<string, unknown>, {
    get(_target, prop) {
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (prop.startsWith("$")) {
        if (!topLevel.has(prop)) topLevel.set(prop, methodMock(prop));
        return topLevel.get(prop);
      }
      if (!models.has(prop)) models.set(prop, modelProxy(prop));
      return models.get(prop);
    },
  });
}

/** Model.method names called since the last `clearPrismaCalls()`, in order. */
export function prismaCalls(): string[] {
  return [...calls];
}

export function clearPrismaCalls(): void {
  calls.length = 0;
}
