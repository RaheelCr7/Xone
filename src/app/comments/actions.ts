"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

function fail(message: string): never {
  redirect(`/comments?error=${encodeURIComponent(message)}`);
}

export async function createPostAction(formData: FormData) {
  const user = await requireUser();

  const text = String(formData.get("text") ?? "").trim();
  const appreciationForRaw = formData.get("appreciationForUserId");
  const appreciationForUserId = appreciationForRaw ? Number(appreciationForRaw) : null;
  const image = formData.get("image");

  if (!text) fail("Write something before posting.");

  let imageData: Uint8Array<ArrayBuffer> | null = null;
  let imageMimeType: string | null = null;

  if (image instanceof File && image.size > 0) {
    if (!ALLOWED_IMAGE_TYPES.has(image.type)) {
      fail("Images must be JPEG, PNG, GIF, or WebP.");
    }
    if (image.size > MAX_IMAGE_BYTES) {
      fail("Image is too large — 5MB max.");
    }
    imageData = new Uint8Array(await image.arrayBuffer());
    imageMimeType = image.type;
  }

  await prisma.post.create({
    data: {
      authorId: user.id,
      text,
      imageData,
      imageMimeType,
      appreciationForUserId: appreciationForUserId || null,
    },
  });

  revalidatePath("/comments");
  redirect("/comments");
}

export async function toggleAppreciationAction(formData: FormData) {
  const user = await requireUser();
  const postId = Number(formData.get("postId"));

  const existing = await prisma.postAppreciation.findUnique({
    where: { postId_userId: { postId, userId: user.id } },
  });

  if (existing) {
    await prisma.postAppreciation.delete({ where: { id: existing.id } });
  } else {
    await prisma.postAppreciation.create({ data: { postId, userId: user.id } });
  }

  revalidatePath("/comments");
  redirect("/comments");
}
