"use client";

import DomainError from "@/components/DomainError";

export default function AnalyticsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Analytics" reset={reset} digest={error.digest} />;
}
