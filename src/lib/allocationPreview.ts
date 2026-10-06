export interface PreviewItem {
   projectId: number;
   name: string;
   percent: number;
}

export type PreviewChange =
   | { mode: "assign"; projectId: number; name: string; percent: number }
   | { mode: "move"; fromProjectId: number; toProjectId: number; toName: string; percent: number }
   | { mode: "release"; fromProjectId: number };

export interface PreviewResult {
   items: PreviewItem[];
   total: number;
   free: number;
   note: string | null;
}

function merge(items: PreviewItem[]): PreviewItem[] {
   const byProject = new Map<number, PreviewItem>();
   for (const item of items) {
      const existing = byProject.get(item.projectId);
      if (existing) existing.percent += item.percent;
      else byProject.set(item.projectId, { ...item });
   }
   return [...byProject.values()];
}

/** What a person's allocation looks like once the chosen change is saved. Pure so the form can show it live. */
export function previewAllocation(current: PreviewItem[], change: PreviewChange | null, firstName = "They"): PreviewResult {
   let items = merge(current);
   let note: string | null = null;

   if (change?.mode === "assign" && change.percent > 0) {
      items = merge([...items, { projectId: change.projectId, name: change.name, percent: change.percent }]);
   } else if (change?.mode === "move") {
      const source = items.find((item) => item.projectId === change.fromProjectId);
      if (source && change.percent > 0) {
         const moved = Math.min(change.percent, source.percent);
         const left = source.percent - moved;
         items = items
            .map((item) => (item.projectId === source.projectId ? { ...item, percent: left } : item))
            .filter((item) => item.percent > 0);
         items = merge([...items, { projectId: change.toProjectId, name: change.toName, percent: moved }]);
         if (left > 0) note = `${firstName} stays on ${source.name} at ${left}% after the move.`;
      }
   } else if (change?.mode === "release") {
      items = items.filter((item) => item.projectId !== change.fromProjectId);
   }

   const total = items.reduce((sum, item) => sum + item.percent, 0);
   if (total > 100) note = `This takes ${firstName} to ${total}%, over 100%. You will be asked to confirm.`;
   return { items, total, free: Math.max(0, 100 - total), note };
}

/** Quick-pick values for the percent slider: half and all of the range, rounded to 5 and never below 5. */
export function quickPercents(max: number): number[] {
   const half = Math.max(5, Math.round(max / 2 / 5) * 5);
   return [...new Set([half, max].filter((value) => value >= 5 && value <= max))].sort((a, b) => a - b);
}
