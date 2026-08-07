"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";

export default function ConfirmSubmitButton({
  confirmMessage,
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  confirmMessage: string;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(event) => {
        if (!window.confirm(confirmMessage)) event.preventDefault();
      }}
      {...props}
    >
      {children}
    </button>
  );
}
