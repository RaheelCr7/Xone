import Skeleton, { ListRowsSkeleton } from "@/components/ui/Skeleton";

export default function AdminUsersLoading() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="mt-2 h-4 w-80" />

      <div className="mt-6 rounded-2xl bg-surface p-5 shadow-[var(--shadow-card)]">
        <Skeleton className="h-9 w-full" />
      </div>

      <div className="mt-8">
        <Skeleton className="h-4 w-24" />
        <div className="mt-3">
          <ListRowsSkeleton rows={5} />
        </div>
      </div>
    </div>
  );
}
