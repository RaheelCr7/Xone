"use client";

import DomainError from "@/components/DomainError";

export default function PerformanceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Performance" reset={reset} />;
}
