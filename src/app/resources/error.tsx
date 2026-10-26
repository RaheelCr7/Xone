"use client";

import DomainError from "@/components/DomainError";

export default function ResourceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Resources" reset={reset} digest={error.digest} />;
}
