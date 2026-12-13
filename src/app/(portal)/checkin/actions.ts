"use server";
import { createClient } from "@/lib/supabase/server";

export type CheckInResult = {
  student_id: string;
  session_id: string;
  result: "checked_in" | "already_checked_in" | "full" | "not_eligible" | "window_closed" | "not_allowed";
  attendance_id: string | null;
  checked_in_at: string | null;
};
export type CheckInState = { results?: CheckInResult[]; error?: string } | null;

// The success screen is only shown after the database confirms each record.
export async function checkInAction(_: CheckInState, formData: FormData): Promise<CheckInState> {
  const items = formData.getAll("item").map(String).map((v) => {
    const [student_id, session_id] = v.split("|");
    return { student_id, session_id };
  });
  if (items.length === 0) return { error: "Choose at least one student." };
  const token = String(formData.get("studio") ?? "") || null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_in", { p_items: items, p_studio_token: token });
  if (error) {
    return { error: "We couldn't reach Break Free, so nothing was recorded yet. Check your connection and try again." };
  }
  return { results: data as CheckInResult[] };
}
