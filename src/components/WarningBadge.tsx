import { WARNING_LABEL, type WarningStatus } from "@/lib/warningTypes";
import Badge from "@/components/ui/Badge";

const VARIANT: Record<WarningStatus, "success" | "warning" | "danger" | "neutral"> = {
  ON_TRACK: "success",
  CAUTION: "warning",
  REVIEW_TRIGGERED: "danger",
  NO_DATA: "neutral",
};

export default function WarningBadge({ status }: { status: WarningStatus | null }) {
  if (!status) return null;
  return <Badge variant={VARIANT[status]}>{WARNING_LABEL[status]}</Badge>;
}
