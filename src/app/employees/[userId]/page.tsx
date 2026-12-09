import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

/** Keep earlier profile bookmarks pointing to the canonical employee detail screen. */
export default async function EmployeeProfilePage({ params }: { params: Promise<{ userId: string }> }) {
   await requireUser();
   const { userId } = await params;
   redirect(`/admin/users/${encodeURIComponent(userId)}`);
}
