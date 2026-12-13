"use client";
import { useActionState } from "react";
import { setPassword } from "../actions";
import { Field, FormMessage, inputClass, primaryButton } from "../fields";
import { SubmitButton } from "@/components/submit-button";

export function SetPasswordForm() {
  const [state, action] = useActionState(setPassword, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <Field label="New password" hint="At least 8 characters.">
        <input name="password" type="password" autoComplete="new-password" minLength={8} required className={inputClass} />
      </Field>
      <Field label="Type it again"><input name="confirm" type="password" autoComplete="new-password" required className={inputClass} /></Field>
      <FormMessage message={state?.error} />
      <SubmitButton className={primaryButton + " mt-2"} pendingText="Saving…">Save and continue</SubmitButton>
    </form>
  );
}
