import type { Metadata } from "next";
import { SetPasswordForm } from "./set-password-form";

export const metadata: Metadata = { title: "Choose a password" };

export default function SetPasswordPage() {
  return (
    <>
      <h1 className="display text-[44px] mt-10">Choose a password</h1>
      <p className="mt-3 text-[15px] text-muted-dark leading-relaxed">
        You&apos;ll stay signed in on this phone, so you won&apos;t need it at every class.
      </p>
      <SetPasswordForm />
    </>
  );
}
