export interface ResourceTimeOff {
   id: number;
   userId: number;
   startDate: string;
   endDate: string;
   label: string;
   /** Fraction of the first/last calendar day covered by leave. */
   startHalf: number;
   endHalf: number;
}

/** Assignment end dates are exclusive; approved leave end dates are inclusive. */
export function assignmentTimeOff(spans: ResourceTimeOff[], userId: number, startDate: string, endDate: string | null): ResourceTimeOff[] {
   return spans.filter((span) => span.userId === userId && span.endDate >= startDate && (endDate === null || span.startDate < endDate));
}
