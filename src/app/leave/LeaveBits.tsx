import Badge from "@/components/ui/Badge";
import { formatDayShort, formatLeaveRange, type AvailabilityStatus, type LeaveStatusValue } from "@/lib/leave/leaveRules";
import type { LeaveRow } from "@/lib/leave/leaveQueries";

const STATUS_VARIANT: Record<LeaveStatusValue, "success" | "danger" | "warning" | "neutral"> = {
   PENDING: "warning", APPROVED: "success", REJECTED: "danger", CANCELLED: "neutral",
};
const STATUS_LABEL: Record<LeaveStatusValue, string> = { PENDING: "Pending", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled" };

export function LeaveStatusBadge({ status }: { status: LeaveStatusValue }) {
   return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABEL[status]}</Badge>;
}

export const AVAILABILITY_LABEL: Record<AvailabilityStatus, string> = {
   AVAILABLE: "Available", PARTIAL: "Partially available", ON_LEAVE: "On leave", INACTIVE: "Inactive",
};

export function AvailabilityBadge({ status }: { status: AvailabilityStatus }) {
   const variant = status === "AVAILABLE" ? "success" : status === "ON_LEAVE" ? "danger" : status === "PARTIAL" ? "warning" : "neutral";
   return <Badge variant={variant}>{AVAILABILITY_LABEL[status]}</Badge>;
}

export const rangeText = (row: Pick<LeaveRow, "startDate" | "endDate" | "startPortion" | "endPortion">) => formatLeaveRange(row);

/** Resource-facing indicator: Available / On Leave / Partial / Upcoming Leave. No type, no reason. */
export function LeaveOverlayBadge({ overlay }: { overlay: { status: AvailabilityStatus; upcoming: { startDate: Date; endDate: Date } | null } }) {
   if (overlay.status === "ON_LEAVE") return <Badge variant="danger">On leave</Badge>;
   if (overlay.status === "PARTIAL") return <Badge variant="warning">Partial (half day)</Badge>;
   if (overlay.status === "INACTIVE") return <Badge variant="neutral">Inactive</Badge>;
   if (overlay.upcoming) return <Badge variant="neutral">Leave from {formatDayShort(overlay.upcoming.startDate)}</Badge>;
   return <span className="text-xs text-slate-400">Available</span>;
}
