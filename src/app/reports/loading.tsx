import Skeleton, { ListRowsSkeleton } from "@/components/ui/Skeleton";

export default function ReportsLoading() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="mt-2 h-4 w-96 max-w-full" />
      <Skeleton className="mt-6 h-9 w-80 max-w-full" />
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 max-w-full" />
        ))}
      </div>
      <div className="mt-6">
        <ListRowsSkeleton rows={6} />
      </div>
    </div>
  );
}
