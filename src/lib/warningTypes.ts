// No "server-only" here and no server-side imports — this file is shared
// by client components (e.g. WarningBadge) as well as server code.

export type WarningStatus = "ON_TRACK" | "CAUTION" | "REVIEW_TRIGGERED" | "NO_DATA";

export const WARNING_LABEL: Record<WarningStatus, string> = {
  ON_TRACK: "On track",
  CAUTION: "Caution",
  REVIEW_TRIGGERED: "Performance review triggered",
  NO_DATA: "No approved scores yet",
};
