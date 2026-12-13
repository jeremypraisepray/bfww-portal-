"use client";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { MeridianIcon } from "@/components/icons";
import { formatTime, timeRange } from "@/lib/format";
import { checkInAction, type CheckInResult } from "./actions";

export type CheckInOption = {
  student_id: string;
  first_name: string;
  session_id: string;
  program_name: string;
  starts_at: string;
  ends_at: string;
  reserved: boolean;
  already_checked_in: boolean;
  spots_left: number;
};

const key = (o: { student_id: string; session_id: string }) => `${o.student_id}|${o.session_id}`;

export function CheckInForm({ options, studio }: { options: CheckInOption[]; studio: string }) {
  const [state, action, pending] = useActionState(checkInAction, null);
  // Pre-select each student's single open class so a one-child family is one tap away.
  const initial = useMemo(() => {
    const byStudent = new Map<string, CheckInOption[]>();
    options.forEach((o) => byStudent.set(o.student_id, [...(byStudent.get(o.student_id) ?? []), o]));
    const picked = new Set<string>();
    byStudent.forEach((list) => {
      const open = list.filter((o) => !o.already_checked_in);
      if (open.length === 1) picked.add(key(open[0]));
    });
    return picked;
  }, [options]);
  const [selected, setSelected] = useState<Set<string>>(initial);

  if (state?.results) return <Results results={state.results} options={options} />;

  const toggle = (k: string) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  });

  return (
    <form action={action} className="flex flex-1 flex-col">
      <input type="hidden" name="studio" value={studio} />
      <fieldset className="mt-6 flex flex-col gap-2.5 px-5">
        <legend className="sr-only">Students to check in</legend>
        {options.map((o) => {
          const k = key(o);
          const on = selected.has(k);
          const disabled = o.already_checked_in || (!o.reserved && o.spots_left <= 0);
          return (
            <label key={k} className={`flex items-center gap-3.5 rounded-[4px] border p-4 ${on ? "border-sand bg-raised" : "border-rule-dark"} ${disabled ? "opacity-70" : ""}`}>
              <input type="checkbox" name="item" value={k} checked={on} disabled={disabled} onChange={() => toggle(k)}
                className="h-6 w-6 shrink-0 accent-sand" />
              <span className="flex flex-1 flex-col gap-1">
                <span className="text-[17px] font-semibold">{o.first_name}</span>
                <span className="text-[14px] text-muted-dark">{o.program_name} · {timeRange(o.starts_at, o.ends_at)}</span>
              </span>
              <span className="text-right text-[12px] font-bold uppercase tracking-[0.04em]">
                {o.already_checked_in ? <span className="text-live-dark">Checked in</span>
                  : o.reserved ? <span className="text-live-dark">Reserved</span>
                  : o.spots_left <= 0 ? <span className="text-red-dark">Full</span>
                  : <span>Walk-in<span className="block font-normal normal-case tracking-normal text-muted-dark">{o.spots_left} spots left</span></span>}
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="sticky bottom-0 mt-auto border-t border-rule-dark bg-ink px-5 pt-4 pb-[calc(28px+env(safe-area-inset-bottom))]">
        {state?.error ? (
          <p role="alert" className="mb-3 text-[14px] text-red-dark">{state.error}</p>
        ) : (
          <p className="mb-3 text-[13px] leading-snug text-muted-dark">Attendance is saved only after Break Free confirms it.</p>
        )}
        <button type="submit" disabled={pending || selected.size === 0}
          className="flex h-16 w-full items-center justify-center gap-3 rounded-[4px] bg-sand text-ink disabled:opacity-50">
          <MeridianIcon size={26} />
          <span className="display text-[24px] tracking-[0.04em]">
            {pending ? "Checking in…" : selected.size > 1 ? `Check in ${selected.size} students` : "Check in"}
          </span>
        </button>
      </div>
    </form>
  );
}

const MESSAGE: Record<CheckInResult["result"], string> = {
  checked_in: "Checked in",
  already_checked_in: "Already checked in",
  full: "Class is full. Please see the front desk.",
  not_eligible: "Not eligible for this class. Please see the front desk.",
  window_closed: "Check-in for this class is closed.",
  not_allowed: "This student isn't on your account.",
};

function Results({ results, options }: { results: CheckInResult[]; options: CheckInOption[] }) {
  const ok = results.filter((r) => r.result === "checked_in" || r.result === "already_checked_in");
  const allOk = ok.length === results.length;
  return (
    <section className="flex flex-1 flex-col items-center px-5">
      <svg width="148" height="148" viewBox="0 0 168 168" fill="none" role="img" aria-label={allOk ? "Check-in confirmed" : "Some check-ins need attention"} className="mt-10">
        <circle cx="84" cy="84" r="80" stroke="#ebdfce" strokeWidth="3" />
        <ellipse cx="84" cy="84" rx="38" ry="80" stroke="#444441" strokeWidth="1.5" />
        <path d="M84 4v160M10 56h148M10 112h148" stroke="#444441" strokeWidth="1.5" />
        <circle cx="84" cy="84" r="34" fill={allOk ? "#ebdfce" : "#d9a54a"} />
        {allOk ? <path d="M69 85l10 10 21-22" stroke="#2c2d2c" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
               : <path d="M84 70v18M84 98v2" stroke="#2c2d2c" strokeWidth="5" strokeLinecap="round" />}
      </svg>
      <h2 className="display mt-6 text-[52px]">{allOk ? "You're in" : "Almost"}</h2>
      <ul className="mt-8 w-full border-t border-rule-dark">
        {results.map((r) => {
          const o = options.find((x) => x.student_id === r.student_id && x.session_id === r.session_id);
          const good = r.result === "checked_in" || r.result === "already_checked_in";
          return (
            <li key={key(r)} className="flex items-center gap-3.5 border-b border-rule-dark py-4">
              <span className={`h-2 w-2 shrink-0 rounded-full ${good ? "bg-live-dark" : "bg-amber-dark"}`} />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="text-[17px] font-semibold">{o?.first_name} · {o?.program_name}</span>
                <span className={`text-[13px] ${good ? "text-muted-dark" : "text-amber-dark"}`}>{MESSAGE[r.result]}</span>
              </span>
              {r.checked_in_at && <span className="text-[13px] font-semibold text-live-dark">{formatTime(r.checked_in_at)}</span>}
            </li>
          );
        })}
      </ul>
      <Link href="/" className="mt-auto mb-[calc(28px+env(safe-area-inset-bottom))] flex h-14 w-full items-center justify-center rounded-[4px] border border-sand font-bold">
        Done
      </Link>
    </section>
  );
}
