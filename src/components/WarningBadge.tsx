import { WARNING_LABEL, type WarningStatus } from "@/lib/warnings";

const STYLE: Record<WarningStatus, string> = {
  ON_TRACK: "bg-emerald-100 text-emerald-800",
  CAUTION: "bg-amber-100 text-amber-800",
  REVIEW_TRIGGERED: "bg-red-100 text-red-800",
  NO_DATA: "bg-neutral-100 text-neutral-500",
};

export default function WarningBadge({ status }: { status: WarningStatus | null }) {
  if (!status) return null;
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STYLE[status]}`}>
      {WARNING_LABEL[status]}
    </span>
  );
}
