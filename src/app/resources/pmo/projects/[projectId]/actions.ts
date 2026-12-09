"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { requireUser } from "@/lib/auth";
import { formDataToObject } from "@/lib/forms";
import { savePmoMilestone, savePmoRisk } from "@/lib/project/pmoTracking";

async function save(form: FormData, kind: "milestone" | "risk") {
   const actor = await requireUser();
   const projectId = Number(form.get("projectId"));
   if (!Number.isSafeInteger(projectId) || projectId <= 0) redirect("/resources/pmo");
   const path = `/resources/pmo/projects/${projectId}`;
   try {
      if (kind === "milestone") await savePmoMilestone(actor, formDataToObject(form));
      else await savePmoRisk(actor, formDataToObject(form));
   } catch (error) {
      if (error instanceof ZodError) redirect(`${path}?error=${encodeURIComponent(error.issues[0]?.message ?? "Check the form.")}`);
      if (error instanceof Error && /access to this project/.test(error.message)) redirect(`${path}?error=${encodeURIComponent(error.message)}`);
      throw error;
   }
   revalidatePath(path);
   revalidatePath("/resources/pmo");
   revalidatePath(`/admin/projects/${projectId}`);
   redirect(`${path}?saved=1`);
}
export async function saveMilestoneAction(form: FormData) { return save(form, "milestone"); }
export async function saveRiskAction(form: FormData) { return save(form, "risk"); }
