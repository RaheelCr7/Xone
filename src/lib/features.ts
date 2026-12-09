/** Build-time switch: enable only when scoring is ready to return to the portal. */
export const SCORING_ENABLED = process.env.NEXT_PUBLIC_SCORING_ENABLED === "true";
export const SCORING_ROUTE_PREFIXES = ["/me", "/team", "/approvals", "/performance", "/dashboard", "/reports", "/analytics", "/concerns", "/admin/kpis", "/admin/management-360"];
export const SCORING_NOTIFICATION_EVENTS = ["SCORE_SUBMITTED", "SCORE_APPROVED", "SCORE_REJECTED", "CONCERN_RAISED", "CONCERN_RESOLVED", "REMINDER_UNSCORED_TEAM", "REMINDER_STALE_APPROVAL", "REMINDER_STALE_CONCERN"];
export function isScoringPath(href: string): boolean {
   const path = href.split(/[?#]/)[0];
   return SCORING_ROUTE_PREFIXES.some(prefix => path === prefix || path.startsWith(`${prefix}/`));
}
export function isScoringEvent(key: string): boolean { return SCORING_NOTIFICATION_EVENTS.includes(key); }

export function isScoringCapability(key: string): boolean { return key.includes("Performance"); }
