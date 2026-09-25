"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCapability } from "@/lib/auth";
import type { BackfillItem } from "@/lib/project/readiness";
import { backfillAssignmentTeamLeads } from "@/lib/project/readinessAccess";
import { ResourceCommandError } from "@/lib/resourceAssignments";

/** The form posts `assignmentId` checkboxes (selected) and one `lead-<assignmentId>` select per row. */
export async function backfillTeamLeadsAction(formData: FormData) {
   const actor = await requireCapability("canEditAssignment");
   const returnTo = String(formData.get("returnTo") ?? "/admin/project-readiness");
   const safeReturn = returnTo.startsWith("/admin/project-readiness") ? returnTo : "/admin/project-readiness";
   const base = safeReturn.split("?")[0];
   const items: BackfillItem[] = [];
   let skippedNoLead = 0;
   for (const raw of formData.getAll("assignmentId")) {
      const assignmentId = Number(raw);
      const teamLeadUserId = Number(formData.get(`lead-${assignmentId}`));
      if (!Number.isInteger(assignmentId) || assignmentId <= 0) continue;
      if (!Number.isInteger(teamLeadUserId) || teamLeadUserId <= 0) { skippedNoLead++; continue; }
      items.push({ assignmentId, teamLeadUserId });
   }
   let query: string;
   try {
      if (items.length === 0) throw new ResourceCommandError(skippedNoLead > 0 ? "Choose a Team Lead for each selected assignment; none is chosen automatically." : "Select at least one assignment.");
      const outcomes = await backfillAssignmentTeamLeads(actor, items);
      const failed = outcomes.filter((outcome) => !outcome.ok);
      const done = outcomes.length - failed.length;
      query = `done=${done}` + (skippedNoLead ? `&skipped=${skippedNoLead}` : "") + (failed.length ? `&failed=${encodeURIComponent(failed.map((f) => `#${f.assignmentId}: ${f.message}`).join(" | ").slice(0, 600))}` : "");
   } catch (error) {
      if (!(error instanceof ResourceCommandError)) throw error;
      query = `error=${encodeURIComponent(error.message)}`;
   }
   revalidatePath("/admin/project-readiness");
   revalidatePath("/attention");
   redirect(`${base}?${query}`);
}
