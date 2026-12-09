"use server";


import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { clearSession, establishSession, hashPassword, requireUser, verifyPassword } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { sniffImageType } from "@/lib/imageType";
import { saveNotificationPreferences } from "@/lib/notificationPrefs";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
import { MIN_PASSWORD_LENGTH } from "@/lib/passwordPolicy";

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
    if (image.size > MAX_IMAGE_BYTES) {
      fail("Image is too large — 5MB max.");
    }
    const bytes = new Uint8Array(await image.arrayBuffer());
    // The browser-declared type is only a hint; the stored type comes from the bytes and is served back verbatim.
    const detected = sniffImageType(bytes);
    if (!detected) fail("Images must be JPEG, PNG, GIF, or WebP.");
    data.profileImage = bytes;
    data.profileImageMimeType = detected;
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

/**
 * Change your own password. Every other session (other devices, and the IT Service Desk, which shares the login) is
 * signed out by bumping sessionVersion; this browser gets a fresh session so the person is not logged out mid-flow.
 */
export async function changePasswordAction(formData: FormData) {
  const user = await requireUser();
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!currentPassword || !newPassword || !confirmPassword) fail("Fill in your current password and the new password twice.");
  if (newPassword.length < MIN_PASSWORD_LENGTH) fail(`The new password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  if (newPassword !== confirmPassword) fail("The new passwords do not match.");
  if (newPassword === currentPassword) fail("Choose a new password that differs from the current one.");

  // Read the hash explicitly: the session user object does not carry it.
  const record = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(currentPassword, record.passwordHash))) fail("The current password is incorrect.");

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, sessionVersion: { increment: 1 } } });
    await writeOperationalAudit(tx, { category: "USER", actorId: user.id, targetUserId: user.id, action: "PASSWORD_CHANGED", details: "Changed own password; other sessions signed out." });
  });
  await establishSession(user.id);

  redirect("/profile?security=password");
}

/** Signs this person out everywhere (every device and the IT Service Desk) by invalidating all existing session tokens. */
export async function signOutEverywhereAction() {
  const user = await requireUser();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { sessionVersion: { increment: 1 } } });
    await writeOperationalAudit(tx, { category: "USER", actorId: user.id, targetUserId: user.id, action: "SIGNED_OUT_EVERYWHERE", details: "Signed out of all sessions." });
  });
  await clearSession();
  redirect("/login");
}
