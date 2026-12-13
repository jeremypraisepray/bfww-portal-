import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireViewer } from "@/lib/viewer";
import { GlobeIcon } from "@/components/icons";

export const metadata: Metadata = { title: "Account" };

const STATUS: Record<string, string> = { active: "Active", hold: "On hold", inactive: "Inactive", archived: "Archived" };

export default async function AccountPage() {
  const viewer = await requireViewer("/account");
  const supabase = await createClient();
  const [{ data: policy }, { data: settings }] = await Promise.all([
    supabase.from("policy_versions").select("version, body").order("version", { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc("portal_settings"),
  ]);
  const links = ((settings as { social_links?: { label: string; url: string }[] } | null)?.social_links ?? []).filter((l) => l.url);

  return (
    <>
      <header className="px-5 pt-5">
        <h1 className="display text-[44px]">Account</h1>
        <p className="mt-2 text-[14px] text-muted-dark">{viewer.fullName ? `${viewer.fullName} · ` : ""}{viewer.email}</p>
      </header>

      <section className="px-5 pt-6">
        <h2 className="eyebrow text-muted-dark">Family</h2>
        <ul className="mt-2 border-t border-rule-dark">
          {viewer.students.map((s) => (
            <li key={s.id} className="flex items-center justify-between border-b border-rule-dark py-3">
              <span>
                <span className="block text-[16px] font-semibold">{s.first_name} {s.last_name}{s.is_self ? " (you)" : ""}</span>
                <span className="text-[13px] text-muted-dark">{s.programs.map((p) => p.name).join(", ") || "No program assigned"}</span>
              </span>
              <span className="text-[13px] font-semibold">{STATUS[s.enrollment_status ?? ""] ?? "—"}</span>
            </li>
          ))}
          {viewer.students.length === 0 && <li className="py-3 text-[14px] text-muted-dark">No students linked yet.</li>}
        </ul>
        <p className="mt-3 text-[13px] text-muted-dark">Every membership bills on the 1st. Hold and cancellation requests arrive in the next update.</p>
      </section>

      {policy && (
        <section className="mx-5 mt-6 rounded-[4px] border border-rule-dark p-4">
          <h2 className="eyebrow text-muted-dark">Membership billing, cancellation and pause policy</h2>
          <div className="mt-2 space-y-2 text-[13px] leading-relaxed whitespace-pre-line">{policy.body}</div>
        </section>
      )}

      {links.length > 0 && (
        <section className="px-5 pt-6">
          <h2 className="eyebrow text-muted-dark">Connect with Break Free</h2>
          <ul className="mt-2 border-t border-rule-dark">
            {links.map((l) => (
              <li key={l.url} className="border-b border-rule-dark">
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex h-14 items-center gap-3 text-[15px] font-semibold">
                  <GlobeIcon size={20} />{l.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form action="/auth/signout" method="post" className="px-5 pt-8">
        <button type="submit" className="h-12 w-full rounded-[4px] border border-rule-dark text-[15px] font-semibold">Sign out</button>
      </form>
    </>
  );
}
