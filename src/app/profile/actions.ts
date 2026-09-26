"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { saveNotificationPreferences } from "@/lib/notificationPrefs";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(message: string): never {
  redirect(`/profile?error=${encodeURIComponent(message)}`);
}

export async function updateProfileAction(formData: FormData) {
  const user = await requireUser();

  const fullName = String(formData.get("fullName") ?? "").trim();
  const emailRaw = String(formData.get("email") ?? "").trim();
  const phoneNumber = String(formData.get("phoneNumber") ?? "").trim();
  const image = formData.get("image");

  if (!fullName) fail("Full name is required.");

  const email = emailRaw || null;
  if (email && !EMAIL_PATTERN.test(email)) {
    fail("Enter a valid email address.");
  }

  const data: {
    fullName: string;
    email: string | null;
    phoneNumber: string | null;
    profileImage?: Uint8Array<ArrayBuffer>;
    profileImageMimeType?: string;
  } = { fullName, email, phoneNumber: phoneNumber || null };

  if (image instanceof File && image.size > 0) {
    if (!ALLOWED_IMAGE_TYPES.has(image.type)) {
      fail("Images must be JPEG, PNG, GIF, or WebP.");
    }
    if (image.size > MAX_IMAGE_BYTES) {
      fail("Image is too large — 5MB max.");
    }
    data.profileImage = new Uint8Array(await image.arrayBuffer());
    data.profileImageMimeType = image.type;
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data });
      await writeOperationalAudit(tx, { category: "USER", actorId: user.id, targetUserId: user.id, action: "PROFILE_UPDATED", details: "Updated personal profile." });
    });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      fail("That email address is already in use.");
    }
    throw error;
  }

  revalidatePath("/profile");
  revalidatePath("/", "layout");
  redirect("/profile?saved=1");
}

export async function saveNotificationPreferencesAction(formData: FormData) {
  const user = await requireUser();
  const enabled = formData.getAll("event").map(String);
  const digest = formData.get("digest") === "on";
  await saveNotificationPreferences(user.id, enabled, digest);
  revalidatePath("/profile");
  redirect("/profile?prefs=saved");
}
