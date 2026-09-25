"use client";

import DomainError from "@/components/DomainError";

export default function ResourceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Resources" reset={reset} />;
}
