"use client";

import DomainError from "@/components/DomainError";

export default function AnalyticsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Analytics" reset={reset} />;
}
