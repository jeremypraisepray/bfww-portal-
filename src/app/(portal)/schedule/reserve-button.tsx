"use client";
import { useActionState } from "react";
import { cancelReservationAction, reserveAction } from "./actions";
import { SubmitButton } from "@/components/submit-button";

export function ReserveButton({ studentId, sessionId }: { studentId: string; sessionId: string }) {
  const [state, action] = useActionState(reserveAction, null);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="student" value={studentId} />
      <input type="hidden" name="session" value={sessionId} />
      <SubmitButton pendingText="…" className="h-11 rounded-[4px] border border-sand px-4 text-[14px] font-bold">Reserve</SubmitButton>
      {state?.error && <span role="alert" className="max-w-40 text-right text-[12px] text-red-dark">{state.error}</span>}
    </form>
  );
}

export function CancelButton({ reservationId }: { reservationId: string }) {
  const [state, action] = useActionState(cancelReservationAction, null);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="reservation" value={reservationId} />
      <SubmitButton pendingText="…" className="h-11 px-3 text-[14px] font-semibold text-muted-dark underline underline-offset-4">Cancel</SubmitButton>
      {state?.error && <span role="alert" className="max-w-40 text-right text-[12px] text-red-dark">{state.error}</span>}
    </form>
  );
}
