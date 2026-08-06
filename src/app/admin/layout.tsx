import { requireAdmin } from "@/lib/auth";
import AdminTabs from "@/components/AdminTabs";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();

  return (
    <div>
      <div className="mx-auto max-w-6xl px-6 pt-8">
        <AdminTabs />
      </div>
      {children}
    </div>
  );
}
