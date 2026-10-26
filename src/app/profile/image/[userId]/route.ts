import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  await requireUser();
  const { userId } = await params;

  const user = await prisma.user.findUnique({
    where: { id: Number(userId) },
    select: { profileImage: true, profileImageMimeType: true },
  });

  if (!user?.profileImage || !user.profileImageMimeType) {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(new Uint8Array(user.profileImage), {
    headers: {
      "Content-Type": user.profileImageMimeType,
      "Cache-Control": "private, max-age=86400",
      // The type was verified from the bytes at upload; never let the browser second-guess it.
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
