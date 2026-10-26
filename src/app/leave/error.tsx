"use client";

import DomainError from "@/components/DomainError";

export default function LeaveError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Leave" reset={reset} digest={error.digest} />;
}
