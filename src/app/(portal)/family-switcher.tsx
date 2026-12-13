import Link from "next/link";
import type { FamilyStudent } from "@/lib/viewer";

export function FamilySwitcher({ students, selectedId, basePath }: { students: FamilyStudent[]; selectedId: string; basePath: string }) {
  if (students.length < 2) return null;
  return (
    <div role="tablist" aria-label="Family member" className="flex gap-2 overflow-x-auto px-5 pt-2 [scrollbar-width:none]">
      {students.map((s) => {
        const active = s.id === selectedId;
        return (
          <Link key={s.id} role="tab" aria-selected={active} href={`${basePath}?s=${s.id}`} scroll={false}
            className={`h-10 shrink-0 rounded-full border px-4 flex items-center text-[14px] font-semibold ${active ? "border-sand bg-sand text-ink" : "border-rule-dark text-sand"}`}>
            {s.first_name}{s.is_self ? " (you)" : ""}
          </Link>
        );
      })}
    </div>
  );
}
