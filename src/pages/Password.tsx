import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { authMessage } from "@/components/ui/AuthForm";
import { Field } from "@/components/ui/controls";
import { Page } from "@/components/ui/Header";
import { useToast } from "@/components/ui/Toast";
import { useUser } from "@/hooks/useAuth";
import { siteUrl, supabase } from "@/lib/supabase";

export function Forgot() {
  const [sent, setSent] = useState(false), [error, setError] = useState("");
  return <Page><h1 className="pt-6 text-[2.6rem]">Reset your password</h1>
    {sent ? <p className="mt-5">If that address has an account, a link is on its way.</p> : <form className="mt-4" onSubmit={async (e) => {
      e.preventDefault(); const r = await supabase?.auth.resetPasswordForEmail(String(new FormData(e.currentTarget).get("email")), { redirectTo: siteUrl("reset/") }); if (r?.error) setError(authMessage(r.error)); else setSent(true);
    }}><Field label="Email" error={error}>{(id) => <input id={id} name="email" type="email" required className="field" autoComplete="email" />}</Field><button className="tag mt-4 w-full">Send the link</button></form>}</Page>;
}
export function Reset() {
  const user = useUser(), go = useNavigate(), say = useToast(), [error, setError] = useState("");
  if (user === undefined) return <div className="min-h-dvh" />;
  return <Page><h1 className="pt-6 text-[2.6rem]">Choose a new password</h1>
    {!user ? <p className="mt-5">This link has expired. <Link className="underline underline-offset-4" to="/forgot/">Send a new one</Link></p> : <form className="mt-4" onSubmit={async (e) => {
      e.preventDefault(); const r = await supabase!.auth.updateUser({ password: String(new FormData(e.currentTarget).get("password")) }); if (r.error) setError(authMessage(r.error)); else { say("Password changed"); go("/my/"); }
    }}><Field label="New password" hint="At least 8 characters." error={error}>{(id) => <input id={id} name="password" type="password" minLength={8} required className="field" autoComplete="new-password" />}</Field><button className="tag mt-4 w-full">Change password</button></form>}</Page>;
}
