import type { AdminCapability } from "@/lib/capabilities";

export type WorkspaceTabKey = "pmo" | "overview" | "cockpit" | "allocation" | "timeline" | "bench" | "requests" | "demand" | "forecast" | "skills";

export interface WorkspaceTab {
   key: WorkspaceTabKey;
   label: string;
   href: string;
   /** Whether the shared Unit/Department filter applies to this tab's data. */
   filters: boolean;
   /** Whether the Department filter applies (requests belong to projects, not departments). */
   departments: boolean;
}

const TABS: (WorkspaceTab & { caps: AdminCapability[] })[] = [
   { key: "overview", label: "Overview", href: "/resources/overview", filters: true, departments: true, caps: ["canViewResources", "canViewAllResources"] },
   { key: "allocation", label: "Allocation", href: "/resources", filters: true, departments: true, caps: ["canViewResources", "canViewBench"] },
   { key: "timeline", label: "Timeline", href: "/resources/timeline", filters: true, departments: true, caps: ["canViewResources", "canViewAllResources"] },
   { key: "bench", label: "Bench", href: "/resources/bench", filters: true, departments: true, caps: ["canViewBench", "canViewResources"] },
];

/** The tabs a person may see: a tab appears when they hold any one of its capabilities. */
export function visibleWorkspaceTabs(can: (capability: AdminCapability) => boolean): WorkspaceTab[] {
   return TABS.filter((tab) => tab.caps.some(can)).map((tab) => ({ key: tab.key, label: tab.label, href: tab.href, filters: tab.filters, departments: tab.departments }));
}
