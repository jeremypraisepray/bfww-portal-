import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { next, error } = await searchParams;
  return (
    <>
      <h1 className="display text-[48px] mt-10">Sign in</h1>
      <p className="mt-3 text-[15px] text-muted-dark leading-relaxed">
        Use the email Break Free has on file for your family.
      </p>
      {error === "link" && (
        <p role="alert" className="mt-4 text-[14px] text-red-dark">That link has expired or was already used. Sign in, or reset your password.</p>
      )}
      <LoginForm next={next ?? "/"} />
      <Link href="/forgot-password" className="mt-6 text-[14px] font-semibold underline underline-offset-4">Forgot your password?</Link>
      <p className="mt-auto pt-10 text-[13px] text-muted-dark leading-relaxed">
        New to the portal? Accounts are created by Break Free staff. Look for your invitation email from engage@breakfreeworldwide.com.
      </p>
    </>
  );
}
