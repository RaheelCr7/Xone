export async function register() {
   if (process.env.NEXT_RUNTIME !== "nodejs") return;
   const { applyOrganizationTimezone } = await import("@/lib/timezone");
   const result = applyOrganizationTimezone();
   if (result.error) console.error(`[timezone] ${result.error}`);
}
