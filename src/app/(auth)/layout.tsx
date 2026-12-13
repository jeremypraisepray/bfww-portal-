import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-ink text-sand flex flex-col">
      <div className="mx-auto w-full max-w-sm flex-1 px-5 pt-12 pb-10 flex flex-col">
        <Logo size={64} />
        {children}
      </div>
    </main>
  );
}
