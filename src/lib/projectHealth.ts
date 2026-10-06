// Project health for the Projects list: which group a project belongs in and why. Pure, no I/O.
export type HealthGroup = "attention" | "ontrack" | "other";

export interface HealthInput {
   status: string;
   startDate: Date | null;
   expectedEndDate: Date | null;
   hasDevelopmentManager: boolean;
   teamLeadCount: number;
}

export interface Timeline {
   percent: number;
   note: string;
}

const DAY = 86_400_000;
const ENDING_SOON_DAYS = 7;
const plural = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

export function projectTimeline(start: Date | null, end: Date | null, now: Date): Timeline {
   const elapsed = start ? Math.floor((now.getTime() - start.getTime()) / DAY) : null;
   const total = start && end ? Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY)) : null;
   const percent = total !== null && elapsed !== null ? Math.min(100, Math.max(0, (elapsed / total) * 100)) : 0;
   let note = "Dates not set";
   if (start && end && total !== null && elapsed !== null) {
      if (elapsed < 0) note = `Starts in ${plural(-elapsed)}`;
      else if (elapsed > total) note = `Planned end passed ${plural(elapsed - total)} ago`;
      else note = `Day ${elapsed} of ${total} · ${plural(total - elapsed)} left`;
   } else if (start && elapsed !== null) {
      note = elapsed < 0 ? `Starts in ${plural(-elapsed)} · no end date set` : `Started ${plural(elapsed)} ago · no end date set`;
   } else if (end) {
      const left = Math.ceil((end.getTime() - now.getTime()) / DAY);
      note = left >= 0 ? `Ends in ${plural(left)} · no start date set` : `Planned end passed ${plural(-left)} ago`;
   }
   return { percent, note };
}

export function projectHealth(input: HealthInput, now: Date): { group: HealthGroup; reasons: string[] } {
   const live = input.status === "PLANNED" || input.status === "ACTIVE";
   const reasons: string[] = [];
   if (live && !input.hasDevelopmentManager) reasons.push("No development manager");
   if (live && input.teamLeadCount === 0) reasons.push("No team lead");
   if (input.status === "ACTIVE" && input.expectedEndDate) {
      const left = Math.ceil((input.expectedEndDate.getTime() - now.getTime()) / DAY);
      if (left < 0) reasons.push(`Planned end passed ${plural(-left)} ago`);
      else if (left <= ENDING_SOON_DAYS) reasons.push(`Ends in ${plural(left)}`);
   }
   if (reasons.length > 0) return { group: "attention", reasons };
   return { group: input.status === "ACTIVE" ? "ontrack" : "other", reasons };
}
