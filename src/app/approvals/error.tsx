"use client";

import DomainError from "@/components/DomainError";

export default function ApprovalsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Approvals" reset={reset} digest={error.digest} />;
}
