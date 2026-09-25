import { PageHeaderSkeleton, StatCardGridSkeleton, CardBlockSkeleton } from "@/components/ui/Skeleton";

export default function MyScorecardLoading() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <PageHeaderSkeleton />
      <div className="mt-5">
        <StatCardGridSkeleton count={2} />
      </div>
      <div className="mt-4 space-y-4">
        <CardBlockSkeleton lines={4} />
        <CardBlockSkeleton lines={3} />
      </div>
    </div>
  );
}
