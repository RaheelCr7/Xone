// Organization timezone. The portal has ONE business timezone (not per-user): "today", review-period ownership dates,
// leave calendar days, release dates and forecast horizons are all evaluated in it. Setting APP_TIMEZONE pins the
// process timezone at startup so every local-date computation in the codebase agrees.

export interface TimezoneResult {
   configured: boolean;
   timezone: string | null;
   error?: string;
}

export function isValidTimezone(zone: string): boolean {
   try {
      new Intl.DateTimeFormat("en-US", { timeZone: zone });
      return true;
   } catch {
      return false;
   }
}

/** Applies APP_TIMEZONE to `env.TZ`. An invalid value is reported and ignored (never crashes the server). */
export function applyOrganizationTimezone(env: Record<string, string | undefined> = process.env): TimezoneResult {
   const zone = env.APP_TIMEZONE?.trim();
   if (!zone) return { configured: false, timezone: env.TZ ?? null };
   if (!isValidTimezone(zone)) return { configured: false, timezone: env.TZ ?? null, error: `APP_TIMEZONE "${zone}" is not a valid IANA timezone; using the server timezone.` };
   env.TZ = zone;
   return { configured: true, timezone: zone };
}
