import { useMemo } from "react";
import { formatInZone, zonedToUtc } from "@/lib/time";
import { Field } from "./controls";

let zones: string[] | undefined;
export const timeZones = () => (zones ??= [...new Set([Intl.DateTimeFormat().resolvedOptions().timeZone, ...Intl.supportedValuesOf("timeZone"), "UTC"])]);

export function DateFields({ local, zone, onLocal, onZone, min, note, sealedNote }: { local: string; zone: string; onLocal: (v: string) => void; onZone: (v: string) => void; min?: string; note?: string; sealedNote?: string }) {
  const list = useMemo(() => { const z = timeZones(); return z.includes(zone) || !zone ? z : [zone, ...z]; }, [zone]);
  let when = ""; try { when = local && zone ? formatInZone(zonedToUtc(local, zone), zone) : ""; } catch {}
  return <>
    <Field label="Opens on" hint={sealedNote ?? (when ? `${when}, ${zone.replace(/_/g, " ")} time.` : note)}>{(id, d) => <input id={id} aria-describedby={d} type="datetime-local" className="field" value={local} min={min} onChange={(e) => onLocal(e.target.value)} />}</Field>
    <Field label="Time zone">{(id) => <select id={id} className="field" value={zone} onChange={(e) => onZone(e.target.value)}>{list.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</select>}</Field>
  </>;
}

