const RETURN_PAGE = /^\/(resources|admin\/users)\/\d+$/;

/** Only a person's resource or Employee Management page may be a post-action destination; anything else falls back. */
export function safeResourceReturnTo(raw: unknown, fallback: string): string {
   return typeof raw === "string" && RETURN_PAGE.test(raw) ? raw : fallback;
}
