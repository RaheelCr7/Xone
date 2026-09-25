import { PageHeaderSkeleton, StatCardGridSkeleton, CardBlockSkeleton } from "@/components/ui/Skeleton";

export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeaderSkeleton />
      <div className="mt-5">
        <StatCardGridSkeleton count={3} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <CardBlockSkeleton lines={5} />
        <CardBlockSkeleton lines={5} />
      </div>
    </div>
  );
}
