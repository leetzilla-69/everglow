import { useEffect, useState } from "react";
import { Link } from "react-router";
import { NOT_CONNECTED, authSettings, emailEnabled, siteUrl, supabase } from "@/lib/supabase";
import { Field } from "./controls";

const WORDS: Record<string, string> = {
  invalid_credentials: "That email and password don’t match.",
  user_already_exists: "There’s already an account with this email. Sign in instead.",
  email_exists: "There’s already an account with this email. Sign in instead.",
  weak_password: "Choose a stronger password of at least 8 characters.",
  email_address_invalid: "That email address doesn’t look right.",
  email_not_confirmed: "Confirm your email first. The link is in your inbox.",
  user_banned: "This account has been blocked.",
  over_request_rate_limit: "Too many tries. Wait a few minutes, then try again.",
  over_email_send_rate_limit: "The site has sent all the emails it can this hour. Try again later.",
};
export const authMessage = (e: { code?: string; message: string }) =>
  WORDS[e.code ?? ""] ?? (/fetch|network/i.test(e.message) ? "You seem to be offline. Check your connection and try again." : e.message);

export function AuthForm({ start = "up", next = "/my/", onDone, beforeRedirect }: { start?: "in" | "up"; next?: string; onDone: () => void; beforeRedirect?: () => void }) {
  const [mode, setMode] = useState(start), [google, setGoogle] = useState(false), [sent, setSent] = useState("");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const back = siteUrl(next.replace(/^\//, ""));
  useEffect(() => { void authSettings().then((s) => setGoogle(s.google)); }, []);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError("");
    if (!supabase) { setError(NOT_CONNECTED); return; }
    setBusy(true);
    const f = new FormData(e.currentTarget), email = String(f.get("email")).trim(), password = String(f.get("password"));
    const r = mode === "up"
      ? await supabase.auth.signUp({ email, password, options: { data: { name: String(f.get("name")).trim().slice(0, 60) }, emailRedirectTo: back } })
      : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (r.error) setError(authMessage(r.error));
    else if (!r.data.session) setSent(email);
    else onDone();
  }
  async function withGoogle() {
    setBusy(true); beforeRedirect?.();
    const r = await supabase!.auth.signInWithOAuth({ provider: "google", options: { redirectTo: back } });
    if (r.error) { setError(authMessage(r.error)); setBusy(false); }
  }
  if (sent) return <p role="status" className="py-4 text-[1.0625rem]">We’ve sent a link to <strong>{sent}</strong>. Open it on this device to finish.</p>;
  return (
    <div>
      {google && <>
        <button type="button" onClick={withGoogle} disabled={busy} className="outline-btn w-full">
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.500c3.500 0 6.600 1.200 9.100 3.600l6.800-6.800C35.800 2.400 30.300 0 24 0 14.600 0 6.500 5.400 2.600 13.200l7.900 6.200C12.400 13.700 17.700 9.500 24 9.500z" /><path fill="#4285F4" d="M47 24.500c0-1.600-.1-3.100-.4-4.500H24v9h12.900c-.6 3-2.200 5.500-4.800 7.200l7.700 6C44.400 38 47 31.800 47 24.500z" /><path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 010-9.200l-7.900-6.200a24 24 0 000 21.600l7.900-6.200z" /><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-7.900 6.200C6.500 42.600 14.600 48 24 48z" /></svg>
          Continue with Google
        </button>
        <p className="py-3 text-center text-sm text-mist">or use your email</p>
      </>}
      <form onSubmit={submit}>
        {mode === "up" && <Field label="Your name">{(id) => <input id={id} name="name" className="field" autoComplete="name" required maxLength={60} />}</Field>}
        <Field label="Email">{(id) => <input id={id} name="email" type="email" className="field" autoComplete="email" required inputMode="email" />}</Field>
        <Field label="Password" hint={mode === "up" ? "At least 8 characters." : undefined}>{(id, d) => <input id={id} aria-describedby={d} name="password" type="password" className="field" autoComplete={mode === "up" ? "new-password" : "current-password"} minLength={mode === "up" ? 8 : undefined} maxLength={128} required />}</Field>
        <p role="alert" className="min-h-6 text-[0.95rem] text-alarm">{error}</p>
        <button className="tag mt-2 w-full" disabled={busy}>{busy ? "One moment…" : mode === "up" ? "Create account" : "Sign in"}</button>
      </form>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6">
        <button type="button" className="quiet" onClick={() => { setMode(mode === "up" ? "in" : "up"); setError(""); }}>{mode === "up" ? "I already have an account" : "Create an account"}</button>
        {mode === "in" && emailEnabled && <Link className="quiet" to="/forgot/">Forgot password</Link>}
      </div>
    </div>
  );
}
