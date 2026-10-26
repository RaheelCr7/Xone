"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, requireCapability } from "@/lib/auth";
import type { SkillCategory } from "@/generated/prisma/client";
import { createSkill } from "@/lib/resourceSkills";

function fail(message: string, path: string): never {
   redirect(`${path}?error=${encodeURIComponent(message)}`);
}

export async function createSkillAction(formData: FormData) {
   const user = await requireUser();
   await requireCapability("canManageSkills");

   const code = String(formData.get("code") ?? "").trim().toUpperCase();
   const name = String(formData.get("name") ?? "").trim();
   const category = String(formData.get("category") ?? "OTHER") as SkillCategory;
   const description = String(formData.get("description") ?? "").trim() || null;

   if (!code || !name) fail("Code and name are required.", "/admin/skills");

   await createSkill({ code, name, category, description, createdBy: user.id });

   revalidatePath("/admin/skills");
   redirect("/admin/skills?created=1");
}
