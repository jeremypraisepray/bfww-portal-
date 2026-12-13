import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/viewer";
import { formatDay, formatTime, nowMs, timeRange } from "@/lib/format";
import { SearchIcon } from "@/components/icons";
import { CheckInButton, CorrectButton, LiveRefresh } from "./roster-controls";

export const metadata: Metadata = { title: "Live roster" };

type Person = { id: string; first_name: string; last_name: string };
type Res = { id: string; status: string; student_id: string; students: Person | null };
type Att = { id: string; status: string; source: string; method: string; checked_in_at: string; student_id: string; reservation_id: string | null; students: Person | null };

const METHOD: Record<string, string> = { qr: "QR", app: "App", staff: "Staff", override: "Override" };

export default async function RosterPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string }> }) {
  await requireStaff();
  const { id } = await params;
  const { q } = await searchParams;
  const supabase = await createClient();
  const { data: session } = await supabase.from("class_sessions")
    .select("id, program_id, starts_at, ends_at, checkin_opens_at, capacity, status, programs(name, assignment, min_age)")
    .eq("id", id).maybeSingle();
  if (!session) notFound();
  const program = session.programs as unknown as { name: string; assignment: string; min_age: number | null } | null;

  const [{ data: resRows }, { data: attRows }] = await Promise.all([
    supabase.from("reservations").select("id, status, student_id, students(id, first_name, last_name)").eq("session_id", id),
    supabase.from("attendance_records").select("id, status, source, method, checked_in_at, student_id, reservation_id, students(id, first_name, last_name)")
      .eq("session_id", id).order("checked_in_at", { ascending: false }),
  ]);
  const reservations = (resRows ?? []) as unknown as Res[];
  const attendance = (attRows ?? []) as unknown as Att[];
  const checkedIn = attendance.filter((a) => a.status === "checked_in");
  const inIds = new Set(checkedIn.map((a) => a.student_id));
  const awaiting = reservations.filter((r) => r.status === "active" && !inIds.has(r.student_id));
  const noShows = reservations.filter((r) => r.status === "no_show" && !inIds.has(r.student_id));
  const cancelled = reservations.filter((r) => r.status === "cancelled" && !inIds.has(r.student_id) && !reservations.some((x) => x.student_id === r.student_id && x.status !== "cancelled"));
  const reservedCount = reservations.filter((r) => r.status !== "cancelled").length;
  const walkIns = checkedIn.filter((a) => a.source === "walk_in").length;
  const openSpots = Math.max(session.capacity - checkedIn.length - awaiting.length, 0);
  const ended = nowMs() > Date.parse(session.ends_at);

  // Students who could be added: assigned to this program (or anyone, when searching an open-by-age class).
  let candidates: Person[] = [];
  const term = (q ?? "").trim();
  if (term || program?.assignment === "staff") {
    let query = supabase.from("students").select("id, first_name, last_name, student_programs!inner(program_id), enrollments!inner(status)")
      .eq("enrollments.status", "active").is("archived_at", null).order("first_name").limit(25);
    if (program?.assignment === "staff") query = query.eq("student_programs.program_id", session.program_id);
    if (term) query = query.or(`first_name.ilike.%${term.replace(/[%,()]/g, "")}%,last_name.ilike.%${term.replace(/[%,()]/g, "")}%`);
    const { data } = await query;
    candidates = ((data ?? []) as unknown as Person[]).filter((p) => !inIds.has(p.id) && !awaiting.some((r) => r.student_id === p.id));
  }

  return (
    <>
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <Link href="/hq" className="underline underline-offset-4">Overview</Link><span aria-hidden>/</span><span>Live roster</span>
        <span className="ml-auto"><LiveRefresh sessionId={id} /></span>
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="eyebrow text-muted">{formatDay(session.starts_at)} · {timeRange(session.starts_at, session.ends_at)} · Check-in opens {formatTime(session.checkin_opens_at)}, open until class ends</p>
          <h1 className="display mt-1.5 text-[56px]">{program?.name}</h1>
          {session.status === "cancelled" && <p className="mt-2 font-bold text-amber">This class is cancelled.</p>}
        </div>
        <div className="grid grid-cols-4">
          <Stat label="Checked in" value={`${checkedIn.length}`} suffix={`/${session.capacity}`} />
          <Stat label="Reserved" value={`${reservedCount}`} note={`${awaiting.length} awaiting`} />
          <Stat label="Walk-ins" value={`${walkIns}`} />
          <Stat label="Open spots" value={`${openSpots}`} note="Reserved seats held" />
        </div>
      </div>

      <form className="mt-7 flex max-w-xl items-center gap-2.5 rounded-[4px] border border-ink bg-white px-3.5" role="search">
        <SearchIcon className="text-muted" />
        <label htmlFor="q" className="sr-only">Search students to check in</label>
        <input id="q" name="q" defaultValue={term} placeholder="Search any eligible student to check in" className="h-11 flex-1 bg-transparent text-[15px] outline-none" />
      </form>

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-[14px]">
          <thead>
            <tr className="eyebrow text-[11px] text-muted [&>th]:border-b-2 [&>th]:border-ink [&>th]:pb-2.5 [&>th]:pr-3 [&>th]:text-left">
              <th>Student</th><th>Reservation</th><th>Status</th><th>Check-in</th><th>Method</th><th className="text-right">Action</th>
            </tr>
          </thead>
          <tbody className="[&>tr>td]:border-b [&>tr>td]:border-rule [&>tr>td]:py-3 [&>tr>td]:pr-3">
            {awaiting.map((r) => (
              <tr key={r.id} className="bg-band">
                <td className="pl-3 font-bold">{name(r.students)}</td><td>Reserved</td>
                <td><Status tone="amber">{ended ? "No-show (pending)" : "Awaiting arrival"}</Status></td><td className="text-muted">—</td><td className="text-muted">—</td>
                <td className="text-right"><CheckInButton studentId={r.student_id} sessionId={id} /></td>
              </tr>
            ))}
            {checkedIn.map((a) => (
              <tr key={a.id}>
                <td className="pl-3 font-bold">{name(a.students)}</td><td>{a.source === "reserved" ? "Reserved" : "Walk-in"}</td>
                <td><Status tone="live">Checked in</Status></td><td>{formatTime(a.checked_in_at)}</td><td>{METHOD[a.method] ?? a.method}</td>
                <td className="text-right"><CorrectButton attendanceId={a.id} sessionId={id} /></td>
              </tr>
            ))}
            {noShows.map((r) => (
              <tr key={r.id}>
                <td className="pl-3 font-bold">{name(r.students)}</td><td>Reserved</td><td><Status tone="red">No-show</Status></td>
                <td className="text-muted">—</td><td className="text-muted">—</td>
                <td className="text-right"><CheckInButton studentId={r.student_id} sessionId={id} label="Mark attended" /></td>
              </tr>
            ))}
            {cancelled.map((r) => (
              <tr key={r.id} className="text-muted">
                <td className="pl-3 font-bold">{name(r.students)}</td><td>Reserved</td><td className="font-bold">Reservation cancelled</td><td>—</td><td>—</td><td />
              </tr>
            ))}
            {candidates.map((p) => (
              <tr key={p.id}>
                <td className="pl-3 font-bold">{name(p)}</td><td className="text-muted">—</td><td className="text-muted">Not checked in</td><td>—</td><td>—</td>
                <td className="text-right"><CheckInButton studentId={p.id} sessionId={id} /></td>
              </tr>
            ))}
            {awaiting.length + checkedIn.length + noShows.length + cancelled.length + candidates.length === 0 && (
              <tr><td colSpan={6} className="py-6 text-center text-muted">No students yet. Search above to check someone in.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-4 max-w-3xl text-[13px] leading-relaxed text-muted">
        When class ends, reserved students who haven&apos;t checked in become no-shows. Unreserved students are never marked no-show. Every correction and override asks for a reason and is saved to the audit log.
      </p>
    </>
  );
}

const name = (p: Person | null) => (p ? `${p.first_name} ${p.last_name}` : "Student");

function Status({ tone, children }: { tone: "live" | "amber" | "red"; children: React.ReactNode }) {
  const c = { live: "text-live bg-live", amber: "text-amber bg-amber", red: "text-red bg-red" }[tone].split(" ");
  return <span className={`inline-flex items-center gap-1.5 text-[13px] font-bold ${c[0]}`}><span className={`h-[7px] w-[7px] rounded-full ${c[1]}`} />{children}</span>;
}

function Stat({ label, value, suffix, note }: { label: string; value: string; suffix?: string; note?: string }) {
  return (
    <div className="px-5 first:pl-0 [&:not(:first-child)]:border-l [&:not(:first-child)]:border-rule">
      <div className="eyebrow text-[11px] text-muted">{label}</div>
      <div className="display mt-1.5 text-[40px]">{value}{suffix && <span className="text-[20px] text-muted">{suffix}</span>}</div>
      {note && <div className="mt-1 text-[12px] text-muted">{note}</div>}
    </div>
  );
}
