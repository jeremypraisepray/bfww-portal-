import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { CheckIcon, GlobeIcon, HomeIcon } from "@/components/icons";
import { requireStaff } from "@/lib/viewer";

export const metadata: Metadata = { title: { default: "HQ", template: "%s · Break Free HQ" } };

const ROLE: Record<string, string> = { owner: "Owner", admin: "Administrator", instructor: "Instructor" };

export default async function HqLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireStaff();
  return (
    <div className="min-h-dvh flex flex-wrap bg-bone text-ink">
      <aside className="flex w-full flex-col gap-6 bg-ink px-3 py-5 text-sand md:min-h-dvh md:w-[232px] md:shrink-0">
        <div className="flex items-center gap-2.5 px-2">
          <Logo size={40} />
          <span className="display text-[24px] tracking-[0.06em]">HQ</span>
        </div>
        <nav aria-label="HQ" className="flex flex-row flex-wrap gap-0.5 md:flex-col">
          <Link href="/hq" className="flex h-10 items-center gap-3 rounded-[4px] px-3 text-[14px] font-semibold text-muted-dark hover:text-sand"><GlobeIcon size={18} />Overview</Link>
          <Link href="/hq#today" className="flex h-10 items-center gap-3 rounded-[4px] px-3 text-[14px] font-semibold text-muted-dark hover:text-sand"><CheckIcon />Today&apos;s rosters</Link>
          {viewer.students.length > 0 && (
            <Link href="/" className="flex h-10 items-center gap-3 rounded-[4px] px-3 text-[14px] font-semibold text-muted-dark hover:text-sand"><HomeIcon size={18} />My family portal</Link>
          )}
        </nav>
        <div className="mt-auto hidden border-t border-rule-dark px-2 pt-3 text-[13px] md:block">
          <div className="font-semibold">{viewer.staffName}</div>
          <div className="mt-0.5 text-muted-dark">{ROLE[viewer.staffRole]}</div>
          <form action="/auth/signout" method="post"><button className="mt-2 text-[13px] underline underline-offset-4">Sign out</button></form>
        </div>
      </aside>
      <main className="min-w-0 flex-[999_1_560px] px-5 py-7 md:px-10">{children}</main>
    </div>
  );
}
