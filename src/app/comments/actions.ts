"use server";


import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { writeOperationalAudit } from "@/lib/auditLog";
import { sniffImageType } from "@/lib/imageType";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function fail(message: string): never {
  redirect(`/comments?error=${encodeURIComponent(message)}`);
}

/** Reads an uploaded image, checking its size and its real format (the browser-declared type is only a hint). */
async function readImage(image: FormDataEntryValue | null): Promise<{ imageData: Uint8Array<ArrayBuffer>; imageMimeType: string } | null> {
  if (!(image instanceof File) || image.size === 0) return null;
  if (image.size > MAX_IMAGE_BYTES) fail("Image is too large — 5MB max.");
  const imageData = new Uint8Array(await image.arrayBuffer());
  const imageMimeType = sniffImageType(imageData);
  if (!imageMimeType) fail("Images must be JPEG, PNG, GIF, or WebP.");
  return { imageData, imageMimeType };
}

export async function createPostAction(formData: FormData) {
  const user = await requireUser();

  const text = String(formData.get("text") ?? "").trim();
  const appreciationForRaw = String(formData.get("appreciationForUserId") ?? "");
  const appreciationForUserId = appreciationForRaw ? Number(appreciationForRaw) : null;

  if (!text) fail("Write something before posting.");
  if (appreciationForUserId !== null && !Number.isInteger(appreciationForUserId)) fail("Choose a person to appreciate.");
  if (appreciationForUserId) {
    const target = await prisma.user.findUnique({ where: { id: appreciationForUserId }, select: { isActive: true } });
    if (!target?.isActive) fail("That person is not an active member of the team.");
  }

  const picture = await readImage(formData.get("image"));

  await prisma.$transaction(async (tx) => {
    const post = await tx.post.create({
      data: {
        authorId: user.id,
        text,
        imageData: picture?.imageData ?? null,
        imageMimeType: picture?.imageMimeType ?? null,
        appreciationForUserId: appreciationForUserId || null,
      },
      select: { id: true },
    });
    await writeOperationalAudit(tx, {
      category: "USER",
      actorId: user.id,
      targetUserId: appreciationForUserId || null,
      action: "POST_CREATED",
      details: `Post #${post.id}${appreciationForUserId ? " (appreciation)" : ""}${picture ? " with image" : ""}.`,
    });
  });

  revalidatePath("/comments");
  redirect("/comments");
}

export async function editPostAction(formData: FormData) {
  const user = await requireUser();
  const postId = Number(formData.get("postId"));

  const post = await prisma.post.findUnique({ where: { id: postId }, select: { authorId: true } });
  if (!post || post.authorId !== user.id) {
    fail("You can only edit your own posts.");
  }

  const text = String(formData.get("text") ?? "").trim();
  if (!text) fail("Write something before saving.");

  const removeImage = formData.get("removeImage") === "on";
  const picture = await readImage(formData.get("image"));

  const data: {
    text: string;
    imageData?: Uint8Array<ArrayBuffer> | null;
    imageMimeType?: string | null;
  } = { text };

  if (picture) {
    data.imageData = picture.imageData;
    data.imageMimeType = picture.imageMimeType;
  } else if (removeImage) {
    data.imageData = null;
    data.imageMimeType = null;
  }

  await prisma.$transaction(async (tx) => {
    // Re-checked inside the transaction so a post cannot change hands between the check and the write.
    const updated = await tx.post.updateMany({ where: { id: postId, authorId: user.id }, data });
    if (updated.count !== 1) throw new Error("POST_NOT_OWNED");
    await writeOperationalAudit(tx, { category: "USER", actorId: user.id, action: "POST_EDITED", details: `Post #${postId}${picture ? ", image replaced" : removeImage ? ", image removed" : ""}.` });
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "POST_NOT_OWNED") fail("You can only edit your own posts.");
    throw error;
  });

  revalidatePath("/comments");
  redirect("/comments");
}

export async function deletePostAction(formData: FormData) {
  const user = await requireUser();
  const postId = Number(formData.get("postId"));

  const post = await prisma.post.findUnique({ where: { id: postId }, select: { authorId: true } });
  if (!post || post.authorId !== user.id) {
    fail("You can only delete your own posts.");
  }

  await prisma.$transaction(async (tx) => {
    const deleted = await tx.post.deleteMany({ where: { id: postId, authorId: user.id } });
    if (deleted.count !== 1) throw new Error("POST_NOT_OWNED");
    await writeOperationalAudit(tx, { category: "USER", actorId: user.id, action: "POST_DELETED", details: `Post #${postId}.` });
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message === "POST_NOT_OWNED") fail("You can only delete your own posts.");
    throw error;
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
