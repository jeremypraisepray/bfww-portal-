import { Suspense } from "react";
import { BottomNav } from "./bottom-nav";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-ink text-sand">
      <div className="mx-auto w-full max-w-md pb-[calc(88px+env(safe-area-inset-bottom))]">{children}</div>
      <Suspense fallback={null}><BottomNav /></Suspense>
    </div>
  );
}
