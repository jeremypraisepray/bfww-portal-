"use client";
import { useActionState } from "react";
import { signIn } from "../actions";
import { Field, FormMessage, inputClass, primaryButton } from "../fields";
import { SubmitButton } from "@/components/submit-button";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(signIn, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Email"><input name="email" type="email" autoComplete="email" required className={inputClass} /></Field>
      <Field label="Password"><input name="password" type="password" autoComplete="current-password" required className={inputClass} /></Field>
      <FormMessage message={state?.error} />
      <SubmitButton className={primaryButton + " mt-2"} pendingText="Signing in…">Sign in</SubmitButton>
    </form>
  );
}
