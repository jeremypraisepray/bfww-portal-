import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isAdminRole, requireStaff } from "@/lib/viewer";
import { chicagoMidnight, chicagoToday, formatLongDate, formatTime, nowMs, timeRange } from "@/lib/format";

type Session = { id: string; starts_at: string; ends_at: string; checkin_opens_at: string; status: string; capacity: number; programs: { name: string } | null; session_instructors: { staff_members: { display_name: string } | null }[] };

export default async function HqOverview() {
  const viewer = await requireStaff();
  const admin = isAdminRole(viewer.staffRole);
  const supabase = await createClient();
  const today = chicagoToday();
  const dayStart = chicagoMidnight(today);
  const dayEnd = new Date(dayStart.getTime() + 86400_000);
  // Week starts Monday (Chicago).
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const weekStart = new Date(dayStart.getTime() - dow * 86400_000);

  let sessionsQuery = supabase.from("class_sessions")
    .select("id, starts_at, ends_at, checkin_opens_at, status, capacity, programs(name), session_instructors(staff_members(display_name))")
    .gte("starts_at", dayStart.toISOString()).lt("starts_at", dayEnd.toISOString()).order("starts_at");
  if (!admin) {
    const { data: mine } = await supabase.from("session_instructors").select("session_id").eq("staff_profile_id", viewer.userId);
    sessionsQuery = sessionsQuery.in("id", (mine ?? []).map((m) => m.session_id as string));
  }
  const { data: sessionRows } = await sessionsQuery;
  const sessions = (sessionRows ?? []) as unknown as Session[];
  const ids = sessions.map((s) => s.id);
  const { data: avail } = ids.length ? await supabase.rpc("session_availability", { p_sessions: ids }) : { data: [] };
  const availability = new Map(((avail ?? []) as { session_id: string; seats_taken: number; checked_in: number }[]).map((a) => [a.session_id, a]));

  const metrics = admin ? await Promise.all([
    supabase.from("enrollments").select("student_id", { count: "exact", head: true }).eq("status", "active"),
    supabase.from("attendance_records").select("student_id").eq("status", "checked_in").gte("checked_in_at", dayStart.toISOString()).lt("checked_in_at", dayEnd.toISOString()),
    supabase.from("attendance_records").select("id", { count: "exact", head: true }).eq("status", "checked_in").gte("checked_in_at", weekStart.toISOString()),
    supabase.from("enrollment_requests").select("id", { count: "exact", head: true }).in("status", ["submitted", "under_review"]),
  ]) : null;
  const todayRows = (metrics?.[1].data ?? []) as { student_id: string }[];

  return (
    <>
      <p className="eyebrow text-muted">{formatLongDate(new Date())} · {formatTime(new Date())}</p>
      <h1 className="display mt-1.5 text-[52px]">Overview</h1>

      {metrics && (
        <section aria-label="Key numbers" className="mt-7 grid grid-cols-2 border-t-2 border-ink lg:grid-cols-5">
          <Metric label="Active students" value={metrics[0].count ?? 0} />
          <Metric label="Class check-ins today" value={todayRows.length} note="Each class counted" />
          <Metric label="Unique students today" value={new Set(todayRows.map((r) => r.student_id)).size} note="Each student once" />
          <Metric label="Check-ins this week" value={metrics[2].count ?? 0} note="Since Monday" />
          <Metric label="Pending requests" value={metrics[3].count ?? 0} />
        </section>
      )}

      <section id="today" aria-label="Today's classes" className="mt-9">
        <h2 className="display text-[26px]">{admin ? "Today's classes" : "Your classes today"}</h2>
        {sessions.length === 0 ? (
          <p className="mt-3 text-[15px] text-muted">No classes scheduled today.</p>
        ) : (
          <div className="mt-3.5 overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-[14px]">
              <thead>
                <tr className="eyebrow text-[11px] text-muted [&>th]:border-b-2 [&>th]:border-ink [&>th]:pb-2.5 [&>th]:pr-3 [&>th]:text-left">
                  <th>Time</th><th>Class</th><th>Status</th><th>Checked in</th><th />
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => {
                  const a = availability.get(s.id);
                  const now = nowMs();
                  const live = s.status === "scheduled" && now >= Date.parse(s.checkin_opens_at) && now <= Date.parse(s.ends_at);
                  const done = now > Date.parse(s.ends_at);
                  return (
                    <tr key={s.id} className="[&>td]:border-b [&>td]:border-rule [&>td]:py-3.5 [&>td]:pr-3">
                      <td>{timeRange(s.starts_at, s.ends_at)}</td>
                      <td>
                        <div className="font-bold">{s.programs?.name}</div>
                        <div className="text-[12px] text-muted">{s.session_instructors.map((i) => i.staff_members?.display_name).filter(Boolean).join(", ") || "No instructor assigned"}</div>
                      </td>
                      <td className="text-[13px] font-bold">
                        {s.status === "cancelled" ? <span className="text-amber">Cancelled</span>
                          : live ? <span className="inline-flex items-center gap-1.5 text-live"><span className="h-[7px] w-[7px] rounded-full bg-live" />Live</span>
                          : done ? <span className="text-muted">Ended</span>
                          : <span className="text-muted">Opens {formatTime(s.checkin_opens_at)}</span>}
                      </td>
                      <td className="font-semibold">{a?.checked_in ?? 0}/{s.capacity}</td>
                      <td className="text-right"><Link href={`/hq/sessions/${s.id}`} className="text-[13px] font-bold underline underline-offset-4">Roster</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function Metric({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="border-b border-rule py-4 pr-4 [&:not(:first-child)]:lg:border-l [&:not(:first-child)]:lg:pl-4">
      <div className="eyebrow text-[11px] text-muted">{label}</div>
      <div className="display mt-2.5 text-[44px]">{value}</div>
      {note && <div className="mt-1.5 text-[12px] text-muted">{note}</div>}
    </div>
  );
}
