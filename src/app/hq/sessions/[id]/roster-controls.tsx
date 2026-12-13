"use client";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { SubmitButton } from "@/components/submit-button";
import { staffCheckInAction, voidAttendanceAction } from "./actions";

export function CheckInButton({ studentId, sessionId, label = "Check in" }: { studentId: string; sessionId: string; label?: string }) {
  const [state, action] = useActionState(staffCheckInAction, null);
  const [override, setOverride] = useState(false);
  return (
    <form action={action} className="flex flex-col items-end gap-1.5">
      <input type="hidden" name="student" value={studentId} />
      <input type="hidden" name="session" value={sessionId} />
      <div className="flex items-center gap-2">
        {state?.error && (
          <label className="flex items-center gap-1.5 text-[12px]">
            <input type="checkbox" name="override" checked={override} onChange={(e) => setOverride(e.target.checked)} /> Override
          </label>
        )}
        <SubmitButton pendingText="…" className="h-9 rounded-[4px] bg-ink px-3.5 text-[13px] font-bold text-sand">{label}</SubmitButton>
      </div>
      {override && <input name="reason" required placeholder="Reason (saved to audit log)" className="h-9 w-56 rounded-[4px] border border-ink/30 px-2 text-[13px]" />}
      {state?.error && <span role="alert" className="max-w-72 text-right text-[12px] text-red">{state.error}</span>}
    </form>
  );
}

export function CorrectButton({ attendanceId, sessionId }: { attendanceId: string; sessionId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(voidAttendanceAction, null);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="h-9 px-2 text-[13px] font-semibold underline underline-offset-4">Correct</button>;
  return (
    <form action={action} className="flex flex-col items-end gap-1.5">
      <input type="hidden" name="attendance" value={attendanceId} />
      <input type="hidden" name="session" value={sessionId} />
      <div className="flex items-center gap-2">
        <input name="reason" required autoFocus placeholder="Why remove this check-in?" className="h-9 w-56 rounded-[4px] border border-ink/30 px-2 text-[13px]" />
        <SubmitButton pendingText="…" className="h-9 rounded-[4px] border border-red px-3 text-[13px] font-bold text-red">Remove</SubmitButton>
      </div>
      {state?.error && <span role="alert" className="text-[12px] text-red">{state.error}</span>}
    </form>
  );
}

/** Refreshes the roster whenever a check-in or reservation changes (Supabase Realtime). */
export function LiveRefresh({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [live, setLive] = useState(false);
  useEffect(() => {
    const supabase = createBrowserSupabase();
    const channel = supabase
      .channel(`roster-${sessionId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_records", filter: `session_id=eq.${sessionId}` }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "reservations", filter: `session_id=eq.${sessionId}` }, () => router.refresh())
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    return () => { supabase.removeChannel(channel); };
  }, [sessionId, router]);
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] font-bold ${live ? "text-live" : "text-muted"}`}>
      <span className={`h-[7px] w-[7px] rounded-full ${live ? "bg-live" : "bg-muted"}`} />{live ? "Updating live" : "Connecting…"}
    </span>
  );
}
