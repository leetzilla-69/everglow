import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { AuthForm } from "@/components/ui/AuthForm";
import { Page } from "@/components/ui/Header";
import { useUser } from "@/hooks/useAuth";
import { api, messageOf } from "@/lib/api";

export default function Claim() {
  const token = useLocation().hash.slice(1), user = useUser(), go = useNavigate(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const accept = async () => { setBusy(true); setError(""); try { go(`/my/space/?id=${await api.claim(token)}`, { replace: true }); } catch (e) { setError(messageOf(e)); setBusy(false); } };
  if (user === undefined) return <div className="min-h-dvh" aria-busy="true" />;
  return (
    <Page>
      <h1 className="pt-8 text-[2.8rem]">Someone made this for you</h1>
      <p className="mt-4 text-[1.0625rem] text-frost/85">People have been leaving you gifts. Once you accept, the space is yours, and only you can open what’s inside.</p>
      {user ? <div className="mt-8"><button className="tag w-full" onClick={accept} disabled={busy}>{busy ? "Opening the door…" : "Accept it"}</button><p className="mt-3 text-sm text-mist">Signed in as {user.email}</p><p role="alert" className="mt-2 text-alarm">{error}</p></div>
        : <div className="mt-6"><AuthForm next={`/claim/#${token}`} onDone={() => void accept()} /></div>}
    </Page>
  );
}
