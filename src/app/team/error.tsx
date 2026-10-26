"use client";

import DomainError from "@/components/DomainError";

export default function TeamError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Team" reset={reset} digest={error.digest} />;
}
