import Link from "next/link";
import { requireAdmin } from "@/lib/auth";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();

  return (
    <div>
      <div className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-6xl gap-4 px-4">
          <Link
            href="/admin/users"
            className="border-b-2 border-transparent px-1 py-3 text-sm text-neutral-600 hover:text-neutral-900"
          >
            Users &amp; hierarchy
          </Link>
          <Link
            href="/admin/designations"
            className="border-b-2 border-transparent px-1 py-3 text-sm text-neutral-600 hover:text-neutral-900"
          >
            Designations &amp; KPIs
          </Link>
          <Link
            href="/admin/roles"
            className="border-b-2 border-transparent px-1 py-3 text-sm text-neutral-600 hover:text-neutral-900"
          >
            Roles
          </Link>
        </div>
      </div>
      {children}
    </div>
  );
}
