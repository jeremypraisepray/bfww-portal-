import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { CloseIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/server";
import { requireViewer } from "@/lib/viewer";
import { formatDay, formatLongDate, formatTime } from "@/lib/format";
import { CheckInForm, type CheckInOption } from "./checkin-form";

export const metadata: Metadata = { title: "Check in" };

export default async function CheckInPage({ searchParams }: { searchParams: Promise<{ studio?: string }> }) {
  const { studio } = await searchParams;
  const viewer = await requireViewer(studio ? `/checkin?studio=${encodeURIComponent(studio)}` : "/checkin");
  const supabase = await createClient();
  const { data } = await supabase.rpc("checkin_options");
  const options = (data ?? []) as CheckInOption[];

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="flex items-center justify-between px-5 pt-4">
        <Link href="/" aria-label="Close check-in" className="flex h-11 w-11 items-center justify-center rounded-full border border-rule-dark">
          <CloseIcon />
        </Link>
        <Logo size={40} />
      </header>
      <section className="px-5 pt-6">
        <p className="eyebrow text-muted-dark">Break Free Pearland · {formatLongDate(new Date())}</p>
        <h1 className="display mt-2 text-[52px]">Who&apos;s here?</h1>
      </section>
      {options.length === 0 ? (
        <NoClassesOpen hasStudents={viewer.students.length > 0} />
      ) : (
        <CheckInForm options={options} studio={studio ?? ""} />
      )}
    </div>
  );
}

async function NoClassesOpen({ hasStudents }: { hasStudents: boolean }) {
  const supabase = await createClient();
  const { data: next } = await supabase.from("class_sessions").select("starts_at, checkin_opens_at, programs(name)")
    .eq("status", "scheduled").gt("checkin_opens_at", new Date().toISOString()).order("checkin_opens_at").limit(1).maybeSingle();
  const n = next as null | { starts_at: string; checkin_opens_at: string; programs: { name: string } | null };
  return (
    <section className="px-5 pt-4">
      <p className="text-[15px] leading-relaxed text-muted-dark">
        {hasStudents
          ? "No classes are open for check-in for your family right now. Check-in opens 30 minutes before class and stays open until class ends."
          : "No students are linked to your account yet."}
      </p>
      {n && (
        <p className="mt-4 text-[15px]">
          Next on the studio schedule: <strong>{n.programs?.name}</strong>, {formatDay(n.starts_at)} at {formatTime(n.starts_at)}.
        </p>
      )}
      <Link href="/" className="mt-8 flex h-14 items-center justify-center rounded-[4px] border border-sand font-bold">Back to home</Link>
    </section>
  );
}
