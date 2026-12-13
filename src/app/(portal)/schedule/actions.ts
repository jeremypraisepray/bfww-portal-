"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ReserveState = { error?: string } | null;

export async function reserveAction(_: ReserveState, formData: FormData): Promise<ReserveState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("reserve", {
    p_student: String(formData.get("student")), p_session: String(formData.get("session")),
  });
  if (error) return { error: error.message };
  revalidatePath("/schedule");
  return null;
}

export async function cancelReservationAction(_: ReserveState, formData: FormData): Promise<ReserveState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_reservation", { p_reservation: String(formData.get("reservation")) });
  if (error) return { error: error.message };
  revalidatePath("/schedule");
  return null;
}
