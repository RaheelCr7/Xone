import Skeleton, { ListRowsSkeleton } from "@/components/ui/Skeleton";

export default function AdminRolesLoading() {
  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="mt-2 h-4 w-96 max-w-full" />
      <div className="mt-8">
        <ListRowsSkeleton rows={4} />
      </div>
    </div>
  );
}
