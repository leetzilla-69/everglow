import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;

/** Null when this build has no database settings. The app says so instead of pretending. */
export const supabase = url && key
  ? createClient(url, key, { auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;

export const NOT_CONNECTED = "This copy of Everglow isn’t connected to its database yet.";
export const emailEnabled = import.meta.env.VITE_EMAIL_ENABLED === "true";

let settings: Promise<{ google: boolean; autoconfirm: boolean }> | undefined;
/** Asks Supabase which sign-in methods are switched on, so no button leads nowhere. */
export const authSettings = () => (settings ??= (async () => {
  if (!url || !key) return { google: false, autoconfirm: true };
  const r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
  const j = await r.json();
  return { google: Boolean(j.external?.google), autoconfirm: Boolean(j.mailer_autoconfirm) };
})().catch(() => { settings = undefined; return { google: false, autoconfirm: true }; }));

const BASE = import.meta.env.BASE_URL;
/** Absolute address of a page, with the trailing slash GitHub Pages expects. */
export const siteUrl = (path = "") => `${location.origin}${BASE}${path}`;
export const inviteUrl = (event: string, slug: string) => siteUrl(`t/${event}/?s=${slug}`);
export const asset = (path: string) => `${BASE}${path}`;
