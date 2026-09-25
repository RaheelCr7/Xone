export type ModuleAvailability<T> =
   | { status: "AVAILABLE"; data: T }
   | { status: "UNAVAILABLE"; reason: string };

export type CompositionStatus = "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";

export async function available<T>(operation: () => Promise<T>, reason: string): Promise<ModuleAvailability<T>> {
   try {
      return { status: "AVAILABLE", data: await operation() };
   } catch {
      return { status: "UNAVAILABLE", reason };
   }
}

export function compositionStatus(parts: ModuleAvailability<unknown>[]): CompositionStatus {
   const availableCount = parts.filter((part) => part.status === "AVAILABLE").length;
   return availableCount === parts.length ? "AVAILABLE" : availableCount === 0 ? "UNAVAILABLE" : "PARTIAL";
}
