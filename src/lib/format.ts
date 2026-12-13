// Every time shown in the app is studio time (America/Chicago), whatever the device's zone.
const TZ = "America/Chicago";

export function formatTime(iso: string | Date) {
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}
export function formatDay(iso: string | Date) {
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }).format(new Date(iso));
}
export function formatWeekday(iso: string | Date) {
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(new Date(iso));
}
export function formatLongDate(iso: string | Date) {
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" }).format(new Date(iso));
}
export function timeRange(start: string, end: string) {
  return `${formatTime(start)}–${formatTime(end)}`;
}
/** YYYY-MM-DD for "today" in Chicago. */
export function chicagoToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
/** UTC instant of midnight Chicago for a YYYY-MM-DD date. */
export function chicagoMidnight(ymd: string) {
  const guess = new Date(`${ymd}T06:00:00Z`); // CST offset; corrected below for CDT
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(guess));
  return new Date(guess.getTime() - (hour % 24) * 3600_000);
}
export function ageOn(dob: string | null, onYmd: string) {
  if (!dob) return null;
  const [y, m, d] = dob.split("-").map(Number);
  const [oy, om, od] = onYmd.split("-").map(Number);
  return oy - y - (om < m || (om === m && od < d) ? 1 : 0);
}
/** Only allow redirects back into this app. */
export function safeNext(next: unknown, fallback = "/") {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

/** Current time. Server components render once per request, so reading the clock here is intended. */
export function nowMs() {
  return Date.now();
}
