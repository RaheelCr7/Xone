"use client";

import DomainError from "@/components/DomainError";

export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
   return <DomainError title="Administration" reset={reset} />;
}
