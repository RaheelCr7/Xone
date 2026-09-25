"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import Button from "@/components/ui/Button";

/** A submit button that disables itself while its form action is running, so a slow click cannot fire the action twice. */
export default function SubmitButton({ children, pendingLabel, ...props }: Omit<ComponentProps<typeof Button>, "type"> & { pendingLabel?: string }) {
   const { pending } = useFormStatus();
   return (
      <Button type="submit" {...props} disabled={pending || props.disabled} aria-busy={pending}>
         {pending && pendingLabel ? pendingLabel : children}
      </Button>
   );
}
