import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";

/** How long texts may be, as set by the site's admin. The database enforces the same numbers. */
export type Limits = { greeting: number; message: number };
let current: Limits = { greeting: 200, message: 2000 }, asked = false;
const listeners = new Set<() => void>();
export async function refreshLimits() {
  if (!supabase) return;
  try { const l = await api.limits(); if (l && l.greeting > 0 && l.message > 0) { current = l; listeners.forEach((f) => f()); } } catch { asked = false; }
}
export const useLimits = () => useSyncExternalStore((f) => {
  listeners.add(f); if (!asked) { asked = true; void refreshLimits(); }
  return () => { listeners.delete(f); };
}, () => current);
