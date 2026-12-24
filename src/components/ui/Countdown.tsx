import { split } from "@/lib/time";

const pad = (n: number) => String(n).padStart(2, "0");
export function Countdown({ to, now, className = "" }: { to: string; now: number; className?: string }) {
  const { days, hours, minutes, seconds } = split(new Date(to).getTime() - now);
  const parts = [days > 0 && [days, days === 1 ? "day" : "days"], [pad(hours), "hrs"], [pad(minutes), "min"], [pad(seconds), "sec"]].filter(Boolean) as [string | number, string][];
  return (
    <div role="timer" aria-label={`${days} days, ${hours} hours and ${minutes} minutes left`} className={`flex items-baseline gap-4 font-display tabular-nums ${className}`}>
      {parts.map(([n, u]) => <span key={u} aria-hidden="true" className="flex items-baseline gap-1"><span className="text-[2.1rem] leading-none text-candle">{n}</span><span className="font-sans text-sm text-mist">{u}</span></span>)}
    </div>
  );
}
