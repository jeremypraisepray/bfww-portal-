"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type RosterState = { error?: string } | null;

export async function staffCheckInAction(_: RosterState, formData: FormData): Promise<RosterState> {
  const session = String(formData.get("session"));
  const override = formData.get("override") === "on";
  const reason = String(formData.get("reason") ?? "").trim() || null;
  const supabase = await createClient();
  const { error } = await supabase.rpc("staff_check_in", {
    p_student: String(formData.get("student")), p_session: session, p_override: override, p_reason: reason,
  });
  if (error) return { error: error.message + (override ? "" : ". Tick override and add a reason if this is approved.") };
  revalidatePath(`/hq/sessions/${session}`);
  return null;
}

export async function voidAttendanceAction(_: RosterState, formData: FormData): Promise<RosterState> {
  const session = String(formData.get("session"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Add a reason for the correction." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_attendance", { p_attendance: String(formData.get("attendance")), p_reason: reason });
  if (error) return { error: error.message };
  revalidatePath(`/hq/sessions/${session}`);
  return null;
}
