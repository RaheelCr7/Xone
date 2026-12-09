import { describe, expect, it } from "vitest";
import { projectTimeOffRows, type TimelineData, type TimelinePerson } from "@/lib/timelineView";
const item = { id: 1, projectId: 10, projectName: "Atlas", percent: 50, startOff: 0, endOff: 12, startLabel: "", endLabel: null, teamLead: "Head", startsLater: false };
const person: TimelinePerson = { userId: 2, name: "Person", subtitle: "Engineer", booked: 100, freeFromOff: null, freeFromLabel: null, items: [item], leave: [{ id: 8, startOff: 4.5, endOff: 8.5, label: "Time off", resumeLabel: "9 Dec" }] };
const data = (people = [person]): TimelineData => ({ span: 14, todayOff: 2, workingOffsets: [0, 1, 2, 3, 4, 7, 8, 9, 10, 11], ticks: [], people });
describe("project time off planning", () => {
   it("counts half days and excludes non-working days", () => {
      expect(projectTimeOffRows(data())).toMatchObject([{ projectId: 10, userId: 2, daysOff: 2, resumeLabel: "9 Dec" }]);
   });
   it("does not double count duplicate project bookings and shows shared people in each affected project", () => {
      const rows = projectTimeOffRows(data([{ ...person, items: [item, { ...item, id: 2 }, { ...item, id: 3, projectId: 11, projectName: "Beacon" }] }]));
      expect(rows.map(row => [row.projectId, row.daysOff])).toEqual([[10, 2], [11, 2]]);
   });
   it("excludes leave outside an assignment and leave that is already over", () => {
      expect(projectTimeOffRows(data([{ ...person, items: [{ ...item, endOff: 4 }] }]))).toEqual([]);
      expect(projectTimeOffRows({ ...data(), planningFromOff: 10 })).toEqual([]);
      expect(projectTimeOffRows({ ...data(), todayOff: null, planningFromOff: 20 })).toEqual([]);
   });
   it("does not invent leave records for people without authorized leave data", () => {
      expect(projectTimeOffRows(data([{ ...person, leave: [] }]))).toEqual([]);
   });
});
