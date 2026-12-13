"use client";
import { useFormStatus } from "react-dom";

export function SubmitButton({ children, pendingText, className = "", ...rest }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || rest.disabled} aria-busy={pending} className={className} {...rest}>
      {pending ? pendingText ?? "Working…" : children}
    </button>
  );
}
