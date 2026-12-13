import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { eligibleProgramIds, getPrograms, requireViewer } from "@/lib/viewer";
import { chicagoToday, formatDay, nowMs, timeRange } from "@/lib/format";
import { FamilySwitcher } from "../family-switcher";
import { EmptyFamily } from "../empty-family";
import { CancelButton, ReserveButton } from "./reserve-button";

export const metadata: Metadata = { title: "Schedule" };

type Session = { id: string; starts_at: string; ends_at: string; checkin_opens_at: string; status: string; cancel_reason: string | null; program_id: string; programs: { name: string } | null };
type EventRow = { id: string; title: string; starts_at: string; ends_at: string | null; location: string | null; program_ids: string[] | null };

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const viewer = await requireViewer("/schedule");
  if (viewer.students.length === 0) return <EmptyFamily email={viewer.email} />;
  const { s } = await searchParams;
  const student = viewer.students.find((x) => x.id === s) ?? viewer.students[0];
  const programs = await getPrograms();
  const programIds = eligibleProgramIds(student, programs);
  const supabase = await createClient();
  const now = new Date();
  const until = new Date(now.getTime() + 14 * 86400_000);

  const [{ data: sessionRows }, { data: eventRows }] = await Promise.all([
    programIds.length
      ? supabase.from("class_sessions").select("id, starts_at, ends_at, checkin_opens_at, status, cancel_reason, program_id, programs(name)")
          .in("program_id", programIds).gt("ends_at", now.toISOString()).lt("starts_at", until.toISOString()).order("starts_at")
      : Promise.resolve({ data: [] }),
    supabase.from("events").select("id, title, starts_at, ends_at, location, program_ids")
      .eq("published", true).gte("starts_at", now.toISOString()).lt("starts_at", until.toISOString()).order("starts_at"),
  ]);
  const sessions = (sessionRows ?? []) as unknown as Session[];
  const ids = sessions.map((x) => x.id);

  const [{ data: resRows }, { data: attRows }, { data: avail }] = ids.length
    ? await Promise.all([
        supabase.from("reservations").select("id, session_id").eq("student_id", student.id).eq("status", "active").in("session_id", ids),
        supabase.from("attendance_records").select("session_id").eq("student_id", student.id).eq("status", "checked_in").in("session_id", ids),
        supabase.rpc("session_availability", { p_sessions: ids }),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const reservation = new Map((resRows ?? []).map((r) => [r.session_id as string, r.id as string]));
  const attended = new Set((attRows ?? []).map((r) => r.session_id as string));
  const seats = new Map(((avail ?? []) as { session_id: string; capacity: number; seats_taken: number }[]).map((a) => [a.session_id, a.capacity - a.seats_taken]));
  const events = ((eventRows ?? []) as EventRow[]).filter((e) => !e.program_ids || e.program_ids.some((p) => programIds.includes(p)));

  type Item = { at: string; kind: "session"; s: Session } | { at: string; kind: "event"; e: EventRow };
  const items: Item[] = [
    ...sessions.map((x) => ({ at: x.starts_at, kind: "session" as const, s: x })),
    ...events.map((e) => ({ at: e.starts_at, kind: "event" as const, e })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const byDay = new Map<string, Item[]>();
  items.forEach((it) => {
    const d = chicagoToday(new Date(it.at));
    byDay.set(d, [...(byDay.get(d) ?? []), it]);
  });
  const today = chicagoToday();
  const eligibleNames = programs.filter((p) => programIds.includes(p.id)).map((p) => p.name);

  return (
    <>
      <header className="px-5 pt-5">
        <h1 className="display text-[44px]">Schedule</h1>
        <p className="mt-2 text-[13px] text-muted-dark">
          {eligibleNames.length ? `${student.first_name}'s classes: ${eligibleNames.join(", ")}. Next 2 weeks.` : `${student.first_name} has no active program yet.`}
        </p>
      </header>
      <FamilySwitcher students={viewer.students} selectedId={student.id} basePath="/schedule" />

      {byDay.size === 0 && <p className="px-5 pt-8 text-[15px] text-muted-dark">Nothing on the schedule in the next two weeks.</p>}
      {[...byDay.entries()].map(([day, list]) => (
        <section key={day} className="px-5 pt-6">
          <h2 className="eyebrow text-muted-dark">{day === today ? "Today · " : ""}{formatDay(list[0].at)}</h2>
          <ul className="mt-2">
            {list.map((it) => it.kind === "event" ? (
              <li key={it.e.id} className="my-2 rounded-[4px] bg-sand px-3.5 py-3 text-ink">
                <span className="eyebrow text-[11px]">Event</span>
                <span className="display mt-0.5 block text-[22px] leading-tight">{it.e.title}</span>
                <span className="text-[13px] text-[#4d4a47]">{it.e.ends_at ? timeRange(it.e.starts_at, it.e.ends_at) : formatDay(it.e.starts_at)}{it.e.location ? ` · ${it.e.location}` : ""}</span>
              </li>
            ) : (
              <SessionRow key={it.s.id} s={it.s} studentId={student.id} reservationId={reservation.get(it.s.id)}
                attended={attended.has(it.s.id)} spots={seats.get(it.s.id) ?? 0} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function SessionRow({ s, studentId, reservationId, attended, spots }: { s: Session; studentId: string; reservationId?: string; attended: boolean; spots: number }) {
  const now = nowMs();
  const started = now >= Date.parse(s.starts_at);
  const checkinOpen = now >= Date.parse(s.checkin_opens_at);
  let status: React.ReactNode;
  let action: React.ReactNode = null;
  if (s.status === "cancelled") status = <span className="text-amber-dark font-semibold">Closed{s.cancel_reason ? `: ${s.cancel_reason}` : ""}</span>;
  else if (attended) status = <span className="text-live-dark font-semibold">Checked in</span>;
  else if (reservationId) {
    status = <span className="text-live-dark font-semibold">Reserved</span>;
    if (!checkinOpen) action = <CancelButton reservationId={reservationId} />;
  } else if (spots <= 0) status = <>Full, 0 spots</>;
  else {
    status = <>{spots} spots</>;
    if (!started) action = <ReserveButton studentId={studentId} sessionId={s.id} />;
  }
  return (
    <li className="flex items-center gap-3.5 border-b border-rule-dark py-3">
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-[16px] font-semibold">{s.programs?.name}</span>
        <span className="text-[13px] text-muted-dark">{timeRange(s.starts_at, s.ends_at)} · {status}</span>
      </span>
      {action}
    </li>
  );
}
