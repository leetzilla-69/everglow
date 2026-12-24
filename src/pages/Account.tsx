import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { authMessage } from "@/components/ui/AuthForm";
import { Field } from "@/components/ui/controls";
import { Page } from "@/components/ui/Header";
import { useToast } from "@/components/ui/Toast";
import { useUser } from "@/hooks/useAuth";
import { api, messageOf } from "@/lib/api";
import { supabase } from "@/lib/supabase";

export default function Account() {
  const user = useUser()!, say = useToast(), go = useNavigate();
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [typed, setTyped] = useState("");
  const [admin, setAdmin] = useState(false);
  useEffect(() => { api.amIAdmin().then(setAdmin, () => {}); }, []);
  const viaEmail = user.identities?.some((i) => i.provider === "email") ?? true;
  const run = async (f: () => Promise<{ error: { code?: string; message: string } | null }>, ok: string) => { setBusy(true); const r = await f(); setBusy(false); say(r.error ? authMessage(r.error) : ok, r.error ? "error" : "ok"); return !r.error; };
  return (
    <Page nav={<Link to="/my/" className="quiet">My spaces</Link>}>
      <h1 className="text-[2.8rem]">Account</h1><p className="mt-1 text-mist">{user.email}</p>
      {admin && <Link to="/admin/" className="outline-btn mt-5">Manage the site</Link>}
      <form className="mt-6" onSubmit={(e) => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get("name")).trim(); void run(() => supabase!.auth.updateUser({ data: { name } }), "Name saved"); }}>
        <Field label="Name">{(id) => <input id={id} name="name" className="field" defaultValue={user.user_metadata.name ?? user.user_metadata.full_name ?? ""} maxLength={60} required autoComplete="name" />}</Field><button className="outline-btn mt-1" disabled={busy}>Save name</button>
      </form>
      {viaEmail && <form className="mt-8 border-t border-line/50 pt-4" onSubmit={async (e) => {
        e.preventDefault(); const el = e.currentTarget, f = new FormData(el); setBusy(true);
        const check = await supabase!.auth.signInWithPassword({ email: user.email!, password: String(f.get("old")) }); setBusy(false);
        if (check.error) { say(check.error.code === "invalid_credentials" ? "Your current password isn’t right." : authMessage(check.error), "error"); return; }
        if (await run(() => supabase!.auth.updateUser({ password: String(f.get("new")) }), "Password changed")) el.reset();
      }}>
        <Field label="Current password">{(id) => <input id={id} name="old" type="password" className="field" required autoComplete="current-password" />}</Field>
        <Field label="New password" hint="At least 8 characters.">{(id, by) => <input id={id} aria-describedby={by} name="new" type="password" minLength={8} className="field" required autoComplete="new-password" />}</Field><button className="outline-btn mt-1" disabled={busy}>Change password</button>
      </form>}
      <div className="mt-8 border-t border-line/50 pt-4"><button className="outline-btn" onClick={async () => { await supabase!.auth.signOut({ scope: "local" }); go("/"); }}>Sign out</button></div>
      <div className="mt-8 border-t border-line/50 pt-4">
        {sure ? <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await api.deleteAccount(); go("/"); say("Your account is gone"); } catch (err) { say(messageOf(err), "error"); setBusy(false); } }}>
          <p className="font-semibold">This deletes your account, every space you own, and every message in them. It can’t be undone.</p>
          <Field label="Type DELETE to confirm">{(id) => <input id={id} className="field" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" />}</Field>
          <div className="mt-2 flex gap-6"><button className="outline-btn text-alarm" disabled={typed !== "DELETE" || busy}>{busy ? "Deleting…" : "Delete everything"}</button><button type="button" className="quiet" onClick={() => setSure(false)}>Cancel</button></div></form>
          : <button className="quiet text-alarm" onClick={() => setSure(true)}>Delete my account</button>}
      </div>
    </Page>
  );
}
