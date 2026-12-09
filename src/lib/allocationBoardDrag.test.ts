// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AllocationBoard from "@/components/AllocationBoard";
import { applyBoardChange } from "@/app/resources/boardActions";
import type { BoardColumn } from "@/lib/allocationBoardView";

vi.mock("@/app/resources/boardActions", () => ({ applyBoardChange: vi.fn(), revertBoardChange: vi.fn() }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement;
let root: Root;
const project: BoardColumn = { projectId: 10, name: "Delivery project", leadsText: "Lead", datesText: "", assignable: true, teamLeads: [{ userId: 9, name: "Team Lead" }], openRequests: 0, openRequestRoles: [], cards: [] };
beforeEach(() => {
   vi.clearAllMocks();
   vi.useFakeTimers();
   container = document.createElement("div");
   document.body.append(container);
   root = createRoot(container);
   HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(async () => {
   await act(async () => root.unmount());
   container.remove();
   vi.clearAllTimers();
   vi.useRealTimers();
});

async function render(assignable = true, canAssign = true) {
   await act(async () => root.render(createElement(AllocationBoard, {
      people: [{ userId: 7, name: "Available Engineer", subtitle: "Software Engineer", discipline: null, total: 0 }],
      columns: [{ ...project, assignable }], disciplines: [], canAssign, canMove: true, todayIso: "2026-12-08",
   })));
}
function dragEvent(type: string, transfer: object) {
   const event = new Event(type, { bubbles: true, cancelable: true });
   Object.defineProperty(event, "dataTransfer", { value: transfer });
   return event;
}
async function drop() {
   const transfer = { setData: vi.fn(), effectAllowed: "", dropEffect: "" };
   const source = container.querySelector('[data-testid="room-person-7"]')!;
   const target = container.querySelector('[data-testid="board-column-10"]')!;
   const over = dragEvent("dragover", transfer);
   // Deliberately deliver native events before React commits drag-start state.
   await act(async () => {
      source.dispatchEvent(dragEvent("dragstart", transfer));
      target.dispatchEvent(over);
      target.dispatchEvent(dragEvent("drop", transfer));
      source.dispatchEvent(dragEvent("dragend", transfer));
   });
   return { transfer, over };
}

describe("dragging available people to projects", () => {
   it("shows every unassigned person and excludes assigned people from the strip", async () => {
      await act(async () => root.render(createElement(AllocationBoard, {
         people: [
            { userId: 1, name: "Free A", subtitle: "Engineer", discipline: null, total: 0 },
            { userId: 2, name: "Free B", subtitle: "Engineer", discipline: null, total: 0 },
            { userId: 3, name: "Shared", subtitle: "Engineer", discipline: null, total: 50 },
            { userId: 4, name: "Assigned", subtitle: "Engineer", discipline: null, total: 100 },
         ],
         columns: [project], disciplines: [], canAssign: true, canMove: true, todayIso: "2026-12-08",
      })));
      const room = container.querySelector('[data-testid="board-room"]')!;
      expect(room.querySelectorAll('[data-testid^="room-person-"]')).toHaveLength(2);
      expect(room.textContent).toContain("Free A");
      expect(room.textContent).toContain("Free B");
      expect(room.textContent).not.toContain("Shared");
      expect(room.textContent).not.toContain("Assigned");
   });

   it("opens the assignment panel for the dropped project even before a drag-start render", async () => {
      await render();
      const { over, transfer } = await drop();
      expect(over.defaultPrevented).toBe(true);
      expect(transfer.dropEffect).toBe("move");
      expect(container.querySelector('[data-testid="board-panel"]')?.textContent).toContain("Available Engineer");
      expect(container.querySelector('input[type="number"]')).toBeNull();
      expect(container.textContent).toContain('Allocation is shared equally');
      expect(applyBoardChange).not.toHaveBeenCalled();
   });

   it("saves the chosen person, project, lead and remaining capacity when Assign is pressed", async () => {
      await render();
      await drop();
      vi.mocked(applyBoardChange).mockResolvedValue({ ok: true, message: "Assigned" });
      const button = [...container.querySelectorAll("button")].find(b => b.textContent === "Assign")!;
      await act(async () => button.click());
      expect(applyBoardChange).toHaveBeenCalledWith({ kind: "assign", userId: 7, assignmentId: null, targetProjectId: 10, teamLeadUserId: 9, percent: 100, date: "2026-12-08" });
      expect(container.querySelector('[data-testid="board-panel"]')).toBeNull();
   });

   it("explains incomplete project leadership without opening an assignment", async () => {
      await render(false);
      await drop();
      expect(container.querySelector('[data-testid="board-hint"]')?.textContent).toContain("Development Manager and a Team Lead");
      expect(container.querySelector('[data-testid="board-panel"]')).toBeNull();
   });

   it("does not make available resources draggable without assignment permission", async () => {
      await render(true, false);
      expect(container.querySelector('[data-testid="room-person-7"]')?.getAttribute("draggable")).toBe("false");
      await drop();
      expect(container.querySelector('[data-testid="board-panel"]')).toBeNull();
   });
});
