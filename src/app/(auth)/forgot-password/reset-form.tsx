"use client";
import { useActionState } from "react";
import { sendResetLink } from "../actions";
import { Field, FormMessage, inputClass, primaryButton } from "../fields";
import { SubmitButton } from "@/components/submit-button";

export function ResetForm() {
  const [state, action] = useActionState(sendResetLink, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <Field label="Email"><input name="email" type="email" autoComplete="email" required className={inputClass} /></Field>
      <FormMessage message={state?.error} />
      <FormMessage message={state?.ok} tone="ok" />
      <SubmitButton className={primaryButton + " mt-2"} pendingText="Sending…">Send reset link</SubmitButton>
    </form>
  );
}
