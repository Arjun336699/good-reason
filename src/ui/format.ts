/** Numbers and dates, the way a person would say them. */

export function duration(ms: number): string {
  const seconds = ms / 1000;
  if (seconds < 1) return "under 1 s";
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

export function money(usd: number): string {
  if (usd === 0) return "$0";
  if (usd < 0.01) return "under 1 cent";
  return `$${usd.toFixed(2)}`;
}

/** "13 Dec 2026" from "2026-12-13", and "Dec 2026" or "2026" when that is all we know. */
export function day(date: string | null): string {
  if (!date) return "no date";
  const [year, month, dayOfMonth] = date.slice(0, 10).split("-").map(Number);
  if (!month) return String(year);
  return new Date(
    Date.UTC(year, month - 1, dayOfMonth || 1),
  ).toLocaleDateString("en-GB", {
    day: dayOfMonth ? "numeric" : undefined,
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** True once the day has come. */
export function isDue(date: string, now = new Date()): boolean {
  return date <= now.toISOString().slice(0, 10);
}

export function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "just now", "12 min ago", "3 h ago", and a date once that says more. */
export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return day(iso);
}
