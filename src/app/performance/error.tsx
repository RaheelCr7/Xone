"use client";

import DomainError from "@/components/DomainError";

export default function PerformanceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Performance" reset={reset} digest={error.digest} />;
}
