import { execFileSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { EVENTS } from "../src/lib/events";
import { utcToZoned } from "../src/lib/time";

export const URL_ = process.env.TEST_SUPABASE_URL ?? "http://127.0.0.1:54321";
export const KEY = process.env.TEST_SUPABASE_KEY!;
/** Direct database access exists only for the local stack; it's used to move opening times into the past. */
export const sql = (q: string) => execFileSync("psql", ["postgresql://postgres:postgres@127.0.0.1:54322/postgres", "-v", "ON_ERROR_STOP=1", "-Atc", q], { encoding: "utf8" }).trim();
export const anon = () => createClient(URL_, KEY, { auth: { persistSession: false } });
let n = 0;
export async function account() {
  const c = anon(), email = `t${Date.now()}${n++}@example.com`, password = "correct-horse-9";
  const { data, error } = await c.auth.signUp({ email, password, options: { data: { name: "Tester" } } });
  if (error) throw error;
  return { c, email, password, id: data.user!.id };
}
export const look = { shape: "cube", wrap: "tartan", color: "#1c4a38", ribbon: "classic", ribbonColor: "#9c1a2d" };
export const inMinutes = (m: number) => utcToZoned(new Date(Date.now() + m * 60_000), "UTC");
export async function space(c: SupabaseClient, extra: object = {}) {
  const { data, error } = await c.rpc("create_space", { p: { event: "christmas", forOther: false, recipientName: "Aina", greeting: "Hello", design: EVENTS.christmas.design, unlockLocal: inMinutes(600), timezone: "UTC", ...extra } });
  if (error) throw error;
  const { data: s } = await c.rpc("owner_space", { p_id: data });
  return s as { id: string; slug: string; gifts: { id: string }[] };
}
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function leave(slug: string, o: Record<string, unknown> = {}, c = anon()) {
  const { data: ticket, error } = await c.rpc("start_gift", { p_slug: slug, p_access: o.p_access ?? null });
  if (error) return { data: null, error, ticket: null };
  await wait(2600);
  const r = await c.rpc("leave_gift", { p_slug: slug, p_ticket: ticket, p_visitor: crypto.randomUUID(), p_message: `Secret ${crypto.randomUUID()}`, p_appearance: look, p_from: "Ben", ...o });
  return { ...r, ticket: ticket as string };
}
/** Pretends the day has come. Only the database owner can do this. */
export const unlock = (id: string) => sql(`alter table public.spaces disable trigger guard_space_date; update public.spaces set unlock_at = now() - interval '1 minute' where id = '${id}'; alter table public.spaces enable trigger guard_space_date;`);
