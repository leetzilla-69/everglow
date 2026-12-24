import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { Countdown } from "@/components/ui/Countdown";
import { Page } from "@/components/ui/Header";
import { Notice } from "@/components/ui/Notice";
import { useServerNow } from "@/hooks";
import { api, messageOf } from "@/lib/api";
import { EVENTS, possessive, spaceTitle } from "@/lib/events";
import { formatInZone } from "@/lib/time";
import type { Keepsake as K } from "@/lib/types";

/** The sender's own page. The token sits after "#", so it is never sent to the web host. */
export default function Keepsake() {
  const token = useLocation().hash.slice(1), [k, set] = useState<K | null | undefined>(undefined), [error, setError] = useState("");
  useEffect(() => { api.keepsake(token).then(set, (e) => setError(messageOf(e))); }, [token]);
  if (error) return <Notice title="This didn’t load"><p>{error}</p></Notice>;
  if (k === null) return <Notice title="We can’t find that gift"><p>The link may be incomplete, or the gift was removed.</p><Link to="/" className="tag mt-7">Make your own</Link></Notice>;
  if (!k) return <div className="min-h-dvh" aria-busy="true" />;
  return <Status k={k} />;
}
function Status({ k }: { k: K }) {
  const now = useServerNow(k.serverNow), ev = EVENTS[k.event], waiting = now < new Date(k.unlockAt).getTime();
  return (
    <Page>
      <div className="mx-auto mt-6 size-32" aria-hidden="true"><div className="relative size-full shadow-[0_24px_70px_-10px_rgb(255_194_122/0.45)]" style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${k.appearance.color}, white 22%), ${k.appearance.color} 60%)` }}>
        {!k.opened && <><i className="absolute inset-y-0 left-1/2 w-5 -translate-x-1/2" style={{ background: k.appearance.ribbonColor }} /><i className="absolute inset-x-0 top-1/2 h-5 -translate-y-1/2" style={{ background: k.appearance.ribbonColor }} /></>}</div></div>
      <h1 className="mt-9 text-center text-[2.5rem]">{k.opened ? `${k.recipientName} opened your ${ev.gift}` : waiting ? `Your ${ev.gift} is sealed` : `Your ${ev.gift} is waiting to be opened`}</h1>
      {waiting && !k.opened && <><Countdown to={k.unlockAt} now={now} className="mt-5 justify-center" /><p className="mt-2 text-center text-mist">until {formatInZone(k.unlockAt, k.timezone)}</p></>}
      {k.reply ? <div className="paper mt-9 px-7 py-6"><p className="text-sm font-semibold">{possessive(k.recipientName)} reply</p><p dir="auto" className="mt-2 whitespace-pre-wrap break-words font-display text-[1.2rem] leading-relaxed">{k.reply}</p></div>
        : <p className="mt-6 text-center text-frost/85">{k.opened ? "No reply yet. If one comes, it’ll be on this page." : "Keep this link. It tells you when it’s opened and shows any reply."}</p>}
      <div className="mt-9 flex flex-wrap justify-center gap-x-8"><Link className="quiet" to={`/t/${k.event}/?s=${k.slug}`}>Visit {spaceTitle(k.event, k.recipientName)}</Link><Link className="quiet" to="/">Make yours</Link></div>
    </Page>
  );
}
