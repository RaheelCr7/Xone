export async function register() {
   if (process.env.NEXT_RUNTIME !== "nodejs") return;
   // Fail at boot, with every problem listed, rather than on the first request that needs a missing setting.
   const { validateEnv } = await import("@/lib/env");
   validateEnv();
   const { applyOrganizationTimezone } = await import("@/lib/timezone");
   const result = applyOrganizationTimezone();
   if (result.error) console.error(`[timezone] ${result.error}`);
}

/**
 * Error hook: every unhandled server error is logged as one structured line (path, method, digest, message
 * — no headers, cookies or bodies). If ERROR_WEBHOOK_URL is set (Slack/Teams/Sentry-relay style JSON endpoint)
 * a short JSON notice is posted too. Failures of the hook itself are swallowed.
 */
export async function onRequestError(
   error: unknown,
   request: { path: string; method: string },
   context: { routerKind: string; routePath: string; routeType: string },
) {
   const err = error as { message?: string; digest?: string };
   const event = {
      at: new Date().toISOString(),
      path: request.path.split("?")[0],
      method: request.method,
      route: context.routePath,
      type: context.routeType,
      digest: err.digest,
      message: String(err.message ?? "unknown error").slice(0, 300),
   };
   console.error(`[server-error] ${JSON.stringify(event)}`);
   const url = process.env.ERROR_WEBHOOK_URL;
   if (!url) return;
   try {
      await fetch(url, {
         method: "POST",
         headers: { "Content-Type": "application/json" },
         body: JSON.stringify({ text: `XOne error on ${event.method} ${event.path}: ${event.message}`, ...event }),
         signal: AbortSignal.timeout(3000),
      });
   } catch {
      // never let error reporting cause another error
   }
}
