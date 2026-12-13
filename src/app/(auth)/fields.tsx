export const inputClass =
  "w-full h-12 rounded-[4px] border border-[#55544f] bg-raised px-3 text-[16px] text-sand placeholder:text-muted-dark focus:border-sand focus:outline-none";
export const primaryButton =
  "w-full h-14 rounded-[4px] bg-sand text-ink display text-[20px] tracking-[0.04em] disabled:opacity-60";

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-semibold mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-[12px] text-muted-dark mt-1.5">{hint}</span>}
    </label>
  );
}

export function FormMessage({ message, tone = "error" }: { message?: string | null; tone?: "error" | "ok" }) {
  if (!message) return null;
  return (
    <p role={tone === "error" ? "alert" : "status"}
       className={`text-[14px] leading-snug ${tone === "error" ? "text-red-dark" : "text-live-dark"}`}>
      {message}
    </p>
  );
}
