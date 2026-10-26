"use client";

import DomainError from "@/components/DomainError";

export default function ReportsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Reports" reset={reset} digest={error.digest} />;
}
