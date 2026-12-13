import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { MeridianIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/server";
import { eligibleProgramIds, getPrograms, requireViewer } from "@/lib/viewer";
import { chicagoMidnight, chicagoToday, formatDay, formatLongDate, formatTime, nowMs } from "@/lib/format";
import { FamilySwitcher } from "./family-switcher";
import { EmptyFamily } from "./empty-family";

const CATEGORY: Record<string, string> = {
  important: "Important", schedule_change: "Schedule change", closure: "Studio closure", event: "Event",
  recital: "Recital", competition: "Competition", rehearsal: "Rehearsal", reminder: "Reminder",
};

export default async function HomePage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const viewer = await requireViewer("/");
  if (viewer.students.length === 0) {
    if (viewer.staffRole) redirect("/hq");
    return <EmptyFamily email={viewer.email} />;
  }
  const { s } = await searchParams;
  const student = viewer.students.find((x) => x.id === s) ?? viewer.students[0];
  const supabase = await createClient();
  const programs = await getPrograms();
  const programIds = eligibleProgramIds(student, programs);
  const today = chicagoToday();
  const monthStart = chicagoMidnight(`${today.slice(0, 7)}-01`).toISOString();
  const nowIso = new Date().toISOString();

  const [nextSession, monthCount, lifetimeCount, announcements] = await Promise.all([
    programIds.length
      ? supabase.from("class_sessions").select("id, starts_at, ends_at, checkin_opens_at, programs(name)")
          .in("program_id", programIds).eq("status", "scheduled").gt("ends_at", nowIso)
          .order("starts_at").limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("attendance_records").select("id", { count: "exact", head: true })
      .eq("student_id", student.id).eq("status", "checked_in").gte("checked_in_at", monthStart),
    supabase.from("attendance_records").select("id", { count: "exact", head: true })
      .eq("student_id", student.id).eq("status", "checked_in"),
    supabase.from("announcements").select("id, title, category, is_pinned, is_important, publish_at")
      .lte("publish_at", nowIso).is("archived_at", null)
      .order("is_pinned", { ascending: false }).order("publish_at", { ascending: false }).limit(3),
  ]);

  const session = nextSession.data as null | { id: string; starts_at: string; ends_at: string; checkin_opens_at: string; programs: { name: string } | null };
  let reserved = false;
  if (session) {
    const { data } = await supabase.from("reservations").select("id").eq("session_id", session.id)
      .eq("student_id", student.id).eq("status", "active").maybeSingle();
    reserved = Boolean(data);
  }
  const now = nowMs();
  const checkinOpen = session ? now >= Date.parse(session.checkin_opens_at) && now <= Date.parse(session.ends_at) : false;
  const isToday = session ? chicagoToday(new Date(session.starts_at)) === today : false;
  const primary = student.programs.find((p) => p.is_primary) ?? student.programs[0];
  const firstName = (viewer.fullName ?? "").split(" ")[0];

  return (
    <>
      <header className="flex items-center justify-between px-5 pt-4 pb-2">
        <div className="flex items-center gap-3">
          <Logo size={40} />
          <div>
            <p className="eyebrow text-muted-dark">{formatLongDate(new Date())}</p>
            <p className="text-[16px] font-semibold">{firstName ? `Hi, ${firstName}` : "Welcome"}</p>
          </div>
        </div>
      </header>

      <FamilySwitcher students={viewer.students} selectedId={student.id} basePath="/" />

      <section className="px-5 pt-5">
        <p className="flex items-center gap-2 text-[13px] text-muted-dark">
          <span>{primary?.name ?? "No program assigned"}</span>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1.5 text-sand">
            <span className={`h-[7px] w-[7px] rounded-full ${student.enrollment_status === "active" ? "bg-live-dark" : "bg-amber-dark"}`} />
            {student.enrollment_status === "active" ? "Active member" : student.enrollment_status === "hold" ? "On hold" : "Not active"}
          </span>
        </p>
        <h1 className="display mt-1.5 text-[44px]">{student.first_name} {student.last_name}</h1>
      </section>

      <section aria-label="Next class" className="mx-5 mt-5 rounded-[4px] bg-raised p-[18px]">
        {session ? (
          <>
            <div className="flex items-baseline justify-between">
              <span className="eyebrow text-muted-dark">Next class · {isToday ? "Today" : formatDay(session.starts_at)}</span>
              {checkinOpen && <span className="text-[12px] font-semibold text-live-dark">Check-in open</span>}
            </div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="display text-[40px]">{formatTime(session.starts_at)}</span>
              <span className="text-[14px] text-muted-dark">{session.programs?.name}{reserved ? " · Reserved" : ""}</span>
            </div>
          </>
        ) : (
          <p className="text-[15px] text-muted-dark">No upcoming classes on the schedule for {student.first_name}.</p>
        )}
        <Link href="/checkin" className="mt-4 flex h-16 items-center justify-center gap-3 rounded-[4px] bg-sand text-ink">
          <MeridianIcon />
          <span className="display text-[24px] tracking-[0.04em]">Check in</span>
        </Link>
      </section>

      <section aria-label="Attendance" className="mx-5 mt-5 grid grid-cols-2 border-y border-rule-dark">
        <div className="py-3.5">
          <div className="display text-[30px]">{monthCount.count ?? 0}</div>
          <div className="mt-1.5 text-[12px] text-muted-dark">Classes this month</div>
        </div>
        <div className="border-l border-rule-dark py-3.5 pl-3.5">
          <div className="display text-[30px]">{lifetimeCount.count ?? 0}</div>
          <div className="mt-1.5 text-[12px] text-muted-dark">Lifetime classes</div>
        </div>
      </section>

      <section aria-label="From Break Free" className="mx-5 mt-6">
        <h2 className="eyebrow text-muted-dark">From Break Free</h2>
        {(announcements.data ?? []).length === 0 ? (
          <p className="py-3 text-[14px] text-muted-dark">No announcements right now.</p>
        ) : (
          <ul>
            {(announcements.data ?? []).map((a) => (
              <li key={a.id} className="flex gap-3 border-b border-rule-dark py-3 last:border-0">
                <span className={`w-[3px] self-stretch rounded ${a.is_important || a.is_pinned ? "bg-amber-dark" : "bg-rule-dark"}`} />
                <span className="flex flex-col gap-0.5">
                  <span className={`eyebrow text-[11px] ${a.is_important || a.is_pinned ? "text-amber-dark" : "text-muted-dark"}`}>
                    {CATEGORY[a.category] ?? a.category}{a.is_pinned ? " · Pinned" : ""}
                  </span>
                  <span className="text-[15px] font-semibold">{a.title}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
