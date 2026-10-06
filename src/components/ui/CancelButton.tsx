"use client";

import { buttonClass } from "@/components/ui/buttonStyles";

export default function CancelButton() {
   return (
      <button type="button" onClick={() => window.history.back()} className={buttonClass({ variant: "secondary" })}>
         Cancel
      </button>
   );
}
