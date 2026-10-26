import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ postId: string }> },
) {
  await requireUser();
  const { postId } = await params;

  const post = await prisma.post.findUnique({
    where: { id: Number(postId) },
    select: { imageData: true, imageMimeType: true },
  });

  if (!post?.imageData || !post.imageMimeType) {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(new Uint8Array(post.imageData), {
    headers: {
      "Content-Type": post.imageMimeType,
      "Cache-Control": "private, max-age=86400",
      // The type was verified from the bytes at upload; never let the browser second-guess it.
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
