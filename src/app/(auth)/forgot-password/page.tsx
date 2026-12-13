import type { Metadata } from "next";
import Link from "next/link";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="display text-[44px] mt-10">Reset password</h1>
      <p className="mt-3 text-[15px] text-muted-dark leading-relaxed">We&apos;ll email you a link to choose a new password.</p>
      <ResetForm />
      <Link href="/login" className="mt-6 text-[14px] font-semibold underline underline-offset-4">Back to sign in</Link>
    </>
  );
}
