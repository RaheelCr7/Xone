"use server";

import { requireUser } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { formDataToObject } from "@/lib/forms";
import { OrganisationHierarchyError, saveOrganisationReporting } from "@/lib/organisationHierarchy";

async function save(form: FormData) {
   const actor = await requireUser();
   try {
      await saveOrganisationReporting(actor, formDataToObject(form));
   } catch (error) {
      let message: string | null = null;
      if (error instanceof OrganisationHierarchyError) message = error.message;
      else if (error instanceof ZodError) message = error.issues[0]?.message ?? "Check the form fields.";
      else if (error && typeof error === "object" && "code" in error) {
         if (error.code === "P2034") message = "The organisation changed while saving. Refresh and try again.";
      }
      if (message) redirect(`/admin/hierarchy?error=${encodeURIComponent(message)}`);
      throw error;
   }
   revalidatePath("/", "layout");
   redirect("/admin/hierarchy?saved=reporting");
}
export async function saveReportingAction(form: FormData) { return save(form); }
