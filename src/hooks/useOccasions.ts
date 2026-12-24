import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { EVENT_IDS, type EventId } from "@/lib/events";
import { supabase } from "@/lib/supabase";

/** Which occasions the site offers. The last answer is remembered, so a page doesn't open with one that's off. */
const KEY = "everglow-occasions";
const clean = (v: unknown): EventId[] => { const on = EVENT_IDS.filter((e) => Array.isArray(v) && v.includes(e)); return on.length ? on : [...EVENT_IDS]; };
let current: EventId[] = (() => { try { return clean(JSON.parse(localStorage.getItem(KEY) ?? "null")); } catch { return [...EVENT_IDS]; } })();
let asked = false;
const listeners = new Set<() => void>();

export async function refreshOccasions() {
  if (!supabase) return;
  try {
    const next = clean(await api.occasions());
    if (next.join() !== current.join()) { current = next; listeners.forEach((f) => f()); }
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* Offline: keep the last answer. The database refuses an occasion that's off anyway. */ }
}
export const useOccasions = () => useSyncExternalStore((f) => {
  listeners.add(f); if (!asked) { asked = true; void refreshOccasions(); }
  return () => { listeners.delete(f); };
}, () => current);
