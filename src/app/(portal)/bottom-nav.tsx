"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarIcon, HomeIcon, UserIcon } from "@/components/icons";

// Rewards and Messages join this bar when those features ship.
const items = [
  { href: "/", label: "Home", Icon: HomeIcon },
  { href: "/schedule", label: "Schedule", Icon: CalendarIcon },
  { href: "/account", label: "Account", Icon: UserIcon },
];

export function BottomNav() {
  const pathname = usePathname();
  const search = useSearchParams();
  const s = search.get("s");
  if (pathname.startsWith("/checkin")) return null;
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 border-t border-rule-dark bg-[#232423] pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex h-[76px] max-w-md">
        {items.map(({ href, label, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link key={href} href={s ? `${href}?s=${s}` : href} aria-current={active ? "page" : undefined}
              className={`flex flex-1 flex-col items-center justify-center gap-1 text-[11px] ${active ? "text-sand font-bold" : "text-muted-dark font-semibold"}`}>
              <Icon />{label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
