/** Offset of a time zone from UTC, in ms, at a given instant. */
function offsetAt(utc: number, timeZone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric",
    }).formatToParts(utc).map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utc / 1000) * 1000;
}

export function isTimeZone(tz: string) {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

/** "2026-12-25T00:00" as wall-clock time in a zone -> the actual instant. */
export function zonedToUtc(local: string, timeZone: string): Date {
  const [d, t] = local.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [h, min] = t.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, day, h, min);
  let guess = wall - offsetAt(wall, timeZone);
  guess = wall - offsetAt(guess, timeZone);
  return new Date(guess);
}

export function utcToZoned(date: Date | string, timeZone: string): string {
  const t = new Date(date).getTime();
  return new Date(t + offsetAt(t, timeZone)).toISOString().slice(0, 16);
}

export function formatInZone(date: Date | string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(date));
}
export function formatDay(date: Date | string, timeZone?: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "long", year: "numeric" }).format(new Date(date));
}

export function defaultLocal(date: [number, number] | null, timeZone: string): string {
  const now = Date.now();
  const today = utcToZoned(new Date(now), timeZone);
  const year = Number(today.slice(0, 4));
  if (date) {
    const mk = (y: number) => `${y}-${String(date[0]).padStart(2, "0")}-${String(date[1]).padStart(2, "0")}T00:00`;
    return zonedToUtc(mk(year), timeZone).getTime() > now ? mk(year) : mk(year + 1);
  }
  return `${utcToZoned(new Date(now + 7 * 864e5), timeZone).slice(0, 10)}T00:00`;
}

export function split(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return { days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60 };
}
