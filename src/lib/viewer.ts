import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ageOn, chicagoToday } from "@/lib/format";

export type StaffRole = "owner" | "admin" | "instructor";
export type Program = { id: string; code: string; name: string; min_age: number | null; max_age: number | null; assignment: "staff" | "open_by_age" };

export type FamilyStudent = {
  id: string;
  first_name: string;
  last_name: string;
  date_of_birth: string | null;
  household_id: string;
  is_self: boolean;
  enrollment_status: string | null;
  programs: { id: string; code: string; name: string; is_primary: boolean }[];
};

export type Viewer = {
  userId: string;
  email: string;
  fullName: string | null;
  staffRole: StaffRole | null;
  staffName: string | null;
  householdIds: string[];
  students: FamilyStudent[];
};

type StudentRow = {
  id: string; first_name: string; last_name: string; date_of_birth: string | null;
  household_id: string; profile_id: string | null;
  enrollments: { status: string } | { status: string }[] | null;
  student_programs: { is_primary: boolean; programs: { id: string; code: string; name: string; sort_order: number } | null }[];
};

/** The signed-in person, their staff role (if any) and the students they can act for. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return null;

  const [{ data: profile }, { data: staff }, { data: guardianRows }] = await Promise.all([
    supabase.from("profiles").select("email, full_name").eq("id", uid).maybeSingle(),
    supabase.from("staff_members").select("role, display_name, active").eq("profile_id", uid).maybeSingle(),
    supabase.from("household_guardians").select("household_id").eq("profile_id", uid),
  ]);
  const householdIds = (guardianRows ?? []).map((r) => r.household_id as string);

  const filter = householdIds.length
    ? `household_id.in.(${householdIds.join(",")}),profile_id.eq.${uid}`
    : `profile_id.eq.${uid}`;
  const { data: rows } = await supabase
    .from("students")
    .select("id, first_name, last_name, date_of_birth, household_id, profile_id, enrollments(status), student_programs(is_primary, programs(id, code, name, sort_order))")
    .or(filter)
    .is("archived_at", null)
    .order("first_name");

  const students: FamilyStudent[] = ((rows ?? []) as unknown as StudentRow[]).map((s) => {
    const enr = Array.isArray(s.enrollments) ? s.enrollments[0] : s.enrollments;
    return {
      id: s.id,
      first_name: s.first_name,
      last_name: s.last_name,
      date_of_birth: s.date_of_birth,
      household_id: s.household_id,
      is_self: s.profile_id === uid,
      enrollment_status: enr?.status ?? null,
      programs: s.student_programs
        .filter((sp) => sp.programs)
        .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.programs!.sort_order - b.programs!.sort_order)
        .map((sp) => ({ id: sp.programs!.id, code: sp.programs!.code, name: sp.programs!.name, is_primary: sp.is_primary })),
    };
  });
  // Put the signed-in adult student last, children first.
  students.sort((a, b) => Number(a.is_self) - Number(b.is_self));

  const activeStaff = staff && staff.active ? staff : null;
  return {
    userId: uid,
    email: (profile?.email as string) ?? (claims.claims.email as string) ?? "",
    fullName: (profile?.full_name as string) ?? null,
    staffRole: (activeStaff?.role as StaffRole) ?? null,
    staffName: (activeStaff?.display_name as string) ?? null,
    householdIds,
    students,
  };
});

export async function requireViewer(next = "/") {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`);
  return viewer;
}

export async function requireStaff() {
  const viewer = await requireViewer("/hq");
  if (!viewer.staffRole) redirect("/");
  return viewer as Viewer & { staffRole: StaffRole };
}

export const isAdminRole = (role: StaffRole | null) => role === "owner" || role === "admin";

/** Program ids a student can attend on a date: staff-assigned, plus open-by-age programs (Hip-Hop 8+). */
export function eligibleProgramIds(student: FamilyStudent, programs: Program[], onYmd = chicagoToday()) {
  if (student.enrollment_status !== "active") return [];
  const age = ageOn(student.date_of_birth, onYmd);
  const fitsAge = (p: Program) =>
    age === null ? true : (p.min_age === null || age >= p.min_age) && (p.max_age === null || age <= p.max_age);
  const assigned = new Set(student.programs.map((p) => p.id));
  return programs
    .filter((p) => fitsAge(p) && (assigned.has(p.id) || (p.assignment === "open_by_age" && age !== null)))
    .map((p) => p.id);
}

export async function getPrograms(): Promise<Program[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("programs").select("id, code, name, min_age, max_age, assignment").eq("active", true).order("sort_order");
  return (data ?? []) as Program[];
}
