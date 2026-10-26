"use client";

import DomainError from "@/components/DomainError";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Administration" reset={reset} digest={error.digest} />;
}
